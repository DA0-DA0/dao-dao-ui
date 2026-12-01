import type { RpcClient } from '@cosmjs/tendermint-rpc'

type JsonRpcRequest = Parameters<RpcClient['execute']>[0]
type JsonRpcSuccessResponse = Awaited<ReturnType<RpcClient['execute']>>

export type ResilientRpcClientOptions = {
  /**
   * Maximum number of JSON-RPC calls sent in one HTTP request. Some RPCs cap
   * batches at 10.
   */
  batchSizeLimit: number
  /**
   * How long a call waits for other calls to join its batch before the batch
   * is sent. A full batch is sent immediately.
   */
  dispatchIntervalMs: number
  /**
   * Maximum number of HTTP requests in flight at once. Calls that wait for a
   * free slot are sent in later, fuller batches.
   */
  maxConcurrentRequests: number
  /**
   * Maximum number of times a batch is sent, across all endpoints, before its
   * calls are rejected.
   */
  maxAttempts: number
  /**
   * Cool-down after the first consecutive failure of an endpoint when it does
   * not send a readable `Retry-After` header. Doubles per consecutive failure.
   */
  baseBackoffMs: number
  /**
   * Upper bound of the exponential cool-down.
   */
  maxBackoffMs: number
  /**
   * Upper bound of a cool-down taken from a `Retry-After` header.
   */
  maxRetryAfterMs: number
  /**
   * How long one HTTP request may take before it is aborted and treated like
   * a network error. Without it, a request that never answers would hold a
   * concurrency slot forever.
   */
  requestTimeoutMs: number
  /**
   * The fetch implementation. Defaults to the global fetch.
   */
  fetch: typeof fetch
  /**
   * Random number source in [0, 1) used for backoff jitter.
   */
  random: () => number
}

const defaultOptions: Omit<ResilientRpcClientOptions, 'fetch'> = {
  batchSizeLimit: 10,
  dispatchIntervalMs: 50,
  maxConcurrentRequests: 6,
  maxAttempts: 5,
  baseBackoffMs: 500,
  maxBackoffMs: 8_000,
  maxRetryAfterMs: 60_000,
  requestTimeoutMs: 30_000,
  random: Math.random,
}

/**
 * HTTP statuses that mean the endpoint is overloaded or temporarily
 * unavailable, so the batch can be sent again (to another endpoint if one is
 * available).
 */
const RETRYABLE_STATUSES = [429, 502, 503, 504]

type QueuedCall = {
  request: JsonRpcRequest
  resolve: (response: JsonRpcSuccessResponse) => void
  reject: (error: unknown) => void
}

type EndpointState = {
  url: string
  /**
   * Consecutive failures, reset by a successful response.
   */
  failures: number
  /**
   * Time (ms since epoch) before which no request is sent to this endpoint.
   */
  coolDownUntil: number
}

class BadStatusError extends Error {
  constructor(readonly status: number) {
    // Same message as cosmjs so existing error matching still applies.
    super(`Bad status on response: ${status}`)
  }
}

const isBroadcast = (request: JsonRpcRequest) =>
  request.method.startsWith('broadcast_tx')

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * A JSON-RPC over HTTP transport for cosmjs Comet/Tendermint clients that
 * tolerates rate-limited public RPC endpoints.
 *
 * - Calls are batched: a batch is sent when it reaches `batchSizeLimit` calls
 *   or `dispatchIntervalMs` after its first call was queued.
 * - At most `maxConcurrentRequests` HTTP requests are in flight at once, and
 *   each is aborted after `requestTimeoutMs`.
 * - HTTP 429, 502, 503, 504, network errors and timeouts cool the endpoint down
 *   (honouring `Retry-After` when readable, otherwise exponential backoff with
 *   jitter) and send the batch to the next endpoint that is not cooling down.
 *   When every endpoint is cooling down, the batch waits for the first one to
 *   recover. After `maxAttempts` sends, the batch's calls reject with the last
 *   error, e.g. `Bad status on response: 429`.
 * - Any other HTTP status of 400 or above rejects the batch immediately.
 * - A JSON-RPC error in an HTTP 200 response rejects only that call, with the
 *   same message format as cosmjs, and is never retried.
 * - Broadcasts (`broadcast_tx_*`) are sent alone and retried only on 429,
 *   where the node certainly did not process them, so a transaction is never
 *   submitted twice.
 */
export class ResilientRpcClient implements RpcClient {
  private readonly options: ResilientRpcClientOptions
  private readonly endpoints: EndpointState[]

  private queue: QueuedCall[] = []
  private broadcastQueue: QueuedCall[] = []
  /**
   * Number of calls at the front of the queue whose batching window has
   * passed. They are sent as soon as a request slot is free.
   */
  private dueCount = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private inFlight = 0

  constructor(
    endpoints: string[],
    options: Partial<ResilientRpcClientOptions> = {}
  ) {
    if (!endpoints.length) {
      throw new Error('ResilientRpcClient needs at least one endpoint.')
    }
    for (const url of endpoints) {
      if (!/^https?:\/\//.test(url)) {
        throw new Error(
          `Endpoint URL is missing a protocol. Expected 'https://' or 'http://': ${url}`
        )
      }
    }

    this.options = {
      ...defaultOptions,
      // Look up the global fetch at call time, so it can be stubbed later.
      // Explicit parameters instead of a rest spread, which the Next.js apps'
      // type check rejects (TS2556) for their fetch typing.
      fetch: (input, init) => globalThis.fetch(input, init),
      ...options,
    }
    if (
      !Number.isSafeInteger(this.options.batchSizeLimit) ||
      this.options.batchSizeLimit < 1
    ) {
      throw new Error('batchSizeLimit must be a safe integer >= 1')
    }
    if (
      !Number.isSafeInteger(this.options.maxConcurrentRequests) ||
      this.options.maxConcurrentRequests < 1
    ) {
      throw new Error('maxConcurrentRequests must be a safe integer >= 1')
    }

    this.endpoints = endpoints.map((url) => ({
      url,
      failures: 0,
      coolDownUntil: 0,
    }))
  }

  execute(request: JsonRpcRequest): Promise<JsonRpcSuccessResponse> {
    return new Promise((resolve, reject) => {
      const call = { request, resolve, reject }
      if (isBroadcast(request)) {
        this.broadcastQueue.push(call)
      } else {
        this.queue.push(call)
      }
      this.pump()
    })
  }

  /**
   * The transport holds no connection and is shared by every client of a
   * chain, so disconnecting one client must not stop it. Queued calls are
   * still sent.
   */
  disconnect(): void {}

  /**
   * Send as many batches as the concurrency limit allows, and make sure a
   * timer is pending for calls whose batching window has not passed yet.
   */
  private pump() {
    while (this.inFlight < this.options.maxConcurrentRequests) {
      if (this.broadcastQueue.length) {
        const call = this.broadcastQueue.shift()!
        this.send([call], true)
        continue
      }

      if (
        this.queue.length &&
        (this.dueCount > 0 || this.queue.length >= this.options.batchSizeLimit)
      ) {
        const batch = this.queue.splice(0, this.options.batchSizeLimit)
        this.dueCount = Math.max(0, this.dueCount - batch.length)
        this.send(batch, false)
        continue
      }

      break
    }

    if (this.queue.length > this.dueCount && this.timer === undefined) {
      this.timer = setTimeout(() => {
        this.timer = undefined
        this.dueCount = this.queue.length
        this.pump()
      }, this.options.dispatchIntervalMs)
    }
  }

  private send(batch: QueuedCall[], broadcast: boolean) {
    this.inFlight++
    this.sendWithRetries(batch, broadcast)
      .catch((error) => {
        // Unexpected failure. Never leave a call pending.
        batch.forEach(({ reject }) => reject(error))
      })
      .finally(() => {
        this.inFlight--
        this.pump()
      })
  }

  private async sendWithRetries(
    batch: QueuedCall[],
    broadcast: boolean
  ): Promise<void> {
    const body = JSON.stringify(batch.map(({ request }) => request))
    let lastError: unknown

    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt++) {
      const endpoint = await this.nextEndpoint()

      let response: Response
      const abortController = new AbortController()
      let timedOut = false
      const timeout = setTimeout(() => {
        timedOut = true
        abortController.abort()
      }, this.options.requestTimeoutMs)
      try {
        response = await this.options.fetch(endpoint.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body,
          signal: abortController.signal,
        })
      } catch (error) {
        lastError = timedOut
          ? new Error(
              `RPC request timed out after ${this.options.requestTimeoutMs} ms`
            )
          : error
        this.markFailure(endpoint)
        // A broadcast may have reached the node, so do not send it again.
        if (broadcast) {
          break
        }
        continue
      } finally {
        clearTimeout(timeout)
      }

      if (RETRYABLE_STATUSES.includes(response.status)) {
        lastError = new BadStatusError(response.status)
        this.markFailure(endpoint, response.headers?.get?.('retry-after'))
        // Only a 429 guarantees the node did not process a broadcast.
        if (broadcast && response.status !== 429) {
          break
        }
        continue
      }

      if (response.status >= 400) {
        lastError = new BadStatusError(response.status)
        break
      }

      endpoint.failures = 0

      let raw: unknown
      try {
        raw = await response.json()
      } catch (error) {
        lastError = error
        break
      }

      this.settle(batch, raw)
      return
    }

    batch.forEach(({ reject }) => reject(lastError))
  }

  /**
   * Settle each call from its element in the JSON-RPC response.
   */
  private settle(batch: QueuedCall[], raw: unknown) {
    // A request with a single entry may be answered with an object.
    const elements = (Array.isArray(raw) ? raw : [raw]) as {
      id?: unknown
      result?: unknown
      error?: unknown
    }[]

    for (const { request, resolve, reject } of batch) {
      const element = elements.find(
        (element) =>
          !!element && typeof element === 'object' && element.id === request.id
      )
      if (!element) {
        reject(
          new Error(
            `RPC response did not contain a result for request ID ${JSON.stringify(
              request.id
            )}.`
          )
        )
      } else if (element.error !== undefined && element.error !== null) {
        // Same format as cosmjs, which error matching depends on.
        reject(new Error(JSON.stringify(element.error)))
      } else {
        resolve({
          jsonrpc: '2.0',
          id: request.id,
          result: element.result,
        } as JsonRpcSuccessResponse)
      }
    }
  }

  /**
   * The first endpoint in list order that is not cooling down. If all are
   * cooling down, wait until the earliest one recovers.
   */
  private async nextEndpoint(): Promise<EndpointState> {
    while (true) {
      const now = Date.now()
      const available = this.endpoints.find(
        ({ coolDownUntil }) => coolDownUntil <= now
      )
      if (available) {
        return available
      }

      const earliest = Math.min(
        ...this.endpoints.map(({ coolDownUntil }) => coolDownUntil)
      )
      await sleep(earliest - now)
    }
  }

  private markFailure(endpoint: EndpointState, retryAfter?: string | null) {
    endpoint.failures++

    const coolDownMs =
      this.parseRetryAfter(retryAfter) ??
      Math.min(
        this.options.maxBackoffMs,
        this.options.baseBackoffMs * 2 ** (endpoint.failures - 1)
      ) *
        (0.5 + this.options.random() / 2)

    // Whole milliseconds, because timers cannot wait for a fraction of one.
    endpoint.coolDownUntil = Math.max(
      endpoint.coolDownUntil,
      Date.now() + Math.ceil(coolDownMs)
    )
  }

  /**
   * Parse a `Retry-After` header (delta seconds or HTTP date) into a delay in
   * milliseconds, capped at `maxRetryAfterMs`. Returns undefined if it is
   * absent or unreadable.
   */
  private parseRetryAfter(value?: string | null): number | undefined {
    if (!value) {
      return
    }

    let ms: number
    const trimmed = value.trim()
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      ms = Number(trimmed) * 1000
    } else {
      const date = Date.parse(trimmed)
      if (isNaN(date)) {
        return
      }
      ms = Math.max(0, date - Date.now())
    }

    return Math.min(ms, this.options.maxRetryAfterMs)
  }
}

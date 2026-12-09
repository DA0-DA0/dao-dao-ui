export type EndpointPoolOptions = {
  /**
   * Cool-down after the first consecutive failure of an endpoint when no
   * readable `Retry-After` value is given. Doubles per consecutive failure.
   */
  baseBackoffMs: number
  /**
   * Upper bound of the exponential cool-down.
   */
  maxBackoffMs: number
  /**
   * Upper bound of a cool-down taken from a `Retry-After` value.
   */
  maxRetryAfterMs: number
  /**
   * Random number source in [0, 1) used for backoff jitter.
   */
  random: () => number
}

const defaultOptions: EndpointPoolOptions = {
  baseBackoffMs: 500,
  maxBackoffMs: 8_000,
  maxRetryAfterMs: 60_000,
  random: Math.random,
}

/**
 * Handle for one endpoint of a pool. Its failure count and cool-down time stay
 * private to the pool.
 */
export type PooledEndpoint = {
  readonly url: string
}

type EndpointState = {
  readonly url: string
  /**
   * Consecutive failures, reset by a success.
   */
  failures: number
  /**
   * Time (ms since epoch) before which the endpoint is not used.
   */
  coolDownUntil: number
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * An ordered list of interchangeable endpoints with per-endpoint cool-downs,
 * shared by the transports that fail over between endpoints (the RPC transport
 * and Secret Network REST queries).
 *
 * The most preferred endpoint that is not cooling down is used. A failure
 * cools an endpoint down, honouring `Retry-After` when given and readable
 * (capped at `maxRetryAfterMs`), otherwise with exponential backoff
 * (`baseBackoffMs` doubling per consecutive failure, up to `maxBackoffMs`)
 * times a random factor between 0.5 and 1. A success resets the endpoint's
 * consecutive failures.
 */
export class EndpointPool {
  readonly urls: readonly string[]

  private readonly options: EndpointPoolOptions
  private readonly endpoints: EndpointState[]

  constructor(urls: string[], options: Partial<EndpointPoolOptions> = {}) {
    if (!urls.length) {
      throw new Error('EndpointPool needs at least one endpoint.')
    }

    this.options = {
      ...defaultOptions,
      ...options,
    }
    this.urls = [...urls]
    this.endpoints = urls.map((url) => ({
      url,
      failures: 0,
      coolDownUntil: 0,
    }))
  }

  /**
   * The first endpoint in list order that is not cooling down. If all are
   * cooling down, wait until the earliest one recovers.
   */
  async next(): Promise<PooledEndpoint> {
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

  /**
   * Cool the endpoint down after a failure.
   */
  markFailure(endpoint: PooledEndpoint, retryAfter?: string | null): void {
    const state = this.getState(endpoint)
    state.failures++

    const coolDownMs =
      this.parseRetryAfter(retryAfter) ??
      Math.min(
        this.options.maxBackoffMs,
        this.options.baseBackoffMs * 2 ** (state.failures - 1)
      ) *
        (0.5 + this.options.random() / 2)

    // Whole milliseconds, because timers cannot wait for a fraction of one.
    state.coolDownUntil = Math.max(
      state.coolDownUntil,
      Date.now() + Math.ceil(coolDownMs)
    )
  }

  /**
   * Reset the endpoint's consecutive failures after it answered.
   */
  markSuccess(endpoint: PooledEndpoint): void {
    this.getState(endpoint).failures = 0
  }

  private getState(endpoint: PooledEndpoint): EndpointState {
    const state = this.endpoints.find(
      (candidate) => candidate === endpoint || candidate.url === endpoint.url
    )
    if (!state) {
      throw new Error(`Endpoint is not in this pool: ${endpoint.url}`)
    }
    return state
  }

  /**
   * Parse a `Retry-After` value (delta seconds or HTTP date) into a delay in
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

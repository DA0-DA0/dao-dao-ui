import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { ResilientRpcClient } from './ResilientRpcClient'

type Request = Parameters<ResilientRpcClient['execute']>[0]

let nextId = 1
const request = (method = 'abci_query'): Request => ({
  jsonrpc: '2.0',
  id: nextId++,
  method,
  params: {},
})

const okResponse = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

const statusResponse = (status: number, headers: Record<string, string> = {}) =>
  new Response('', { status, headers })

/**
 * Echo a result for every request in the batch.
 */
const echo = (body: string) =>
  okResponse(
    (JSON.parse(body) as Request[]).map(({ id }) => ({
      jsonrpc: '2.0',
      id,
      result: { id },
    }))
  )

type Call = { url: string; body: Request[]; at: number }

/**
 * A fetch mock that records each call and answers with `respond`.
 */
const makeFetch = (
  respond: (call: Call, index: number) => Response | Promise<Response>
) => {
  const calls: Call[] = []
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const call = {
      url,
      body: JSON.parse(init.body as string) as Request[],
      at: Date.now(),
    }
    calls.push(call)
    return respond(call, calls.length - 1)
  })
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls }
}

const settled = <T>(promise: Promise<T>) => {
  const state: { status: 'pending' | 'fulfilled' | 'rejected'; value?: any } = {
    status: 'pending',
  }
  promise.then(
    (value) => {
      state.status = 'fulfilled'
      state.value = value
    },
    (error) => {
      state.status = 'rejected'
      state.value = error
    }
  )
  return state
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('batching', () => {
  test('25 calls in one tick are sent as batches of 10, 10 and 5', async () => {
    const { fetch, calls } = makeFetch(({ body }) => echo(JSON.stringify(body)))
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const requests = Array.from({ length: 25 }, () => request())
    const promises = requests.map((r) => client.execute(r))
    await vi.runAllTimersAsync()

    const responses = await Promise.all(promises)
    expect(calls.map(({ body }) => body.length)).toEqual([10, 10, 5])
    expect(responses.map(({ id }) => id)).toEqual(requests.map(({ id }) => id))
    expect(responses[3].result).toEqual({ id: requests[3].id })
  })

  test('calls spread over 40 ms are sent in one request', async () => {
    const { fetch, calls } = makeFetch(({ body }) => echo(JSON.stringify(body)))
    const client = new ResilientRpcClient(['https://a'], { fetch })

    // Queued at 0, 10, 20, 30 and 40 ms.
    const promises = []
    for (let i = 0; i < 5; i++) {
      if (i > 0) {
        await vi.advanceTimersByTimeAsync(10)
      }
      promises.push(client.execute(request()))
    }
    expect(calls).toHaveLength(0)

    await vi.runAllTimersAsync()
    await Promise.all(promises)
    expect(calls).toHaveLength(1)
    expect(calls[0].body).toHaveLength(5)
    // Sent 50 ms after the first call was queued.
    expect(calls[0].at).toBe(new Date('2026-12-01T00:00:00.050Z').getTime())
  })

  test('a single call is still sent as a JSON array', async () => {
    const { fetch, calls } = makeFetch(({ body }) => echo(JSON.stringify(body)))
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const promise = client.execute(request())
    await vi.runAllTimersAsync()
    await promise
    expect(Array.isArray(calls[0].body)).toBe(true)
  })
})

describe('concurrency', () => {
  test('never more than maxConcurrentRequests requests in flight', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const { fetch, calls } = makeFetch(async ({ body }) => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((r) => setTimeout(r, 1000))
      inFlight--
      return echo(JSON.stringify(body))
    })
    const client = new ResilientRpcClient(['https://a'], {
      fetch,
      maxConcurrentRequests: 2,
    })

    // 20 calls fill two batches, which take both slots.
    const first = Array.from({ length: 20 }, () => client.execute(request()))
    await vi.advanceTimersByTimeAsync(100)
    expect(calls).toHaveLength(2)

    // 25 more calls wait for a slot instead of being sent.
    const second = Array.from({ length: 25 }, () => client.execute(request()))
    await vi.advanceTimersByTimeAsync(500)
    expect(calls).toHaveLength(2)

    await vi.runAllTimersAsync()
    await Promise.all([...first, ...second])

    expect(maxInFlight).toBe(2)
    // The waiting calls leave in full batches.
    expect(calls.map(({ body }) => body.length)).toEqual([10, 10, 10, 10, 5])
  })
})

describe('JSON-RPC responses', () => {
  test('a JSON-RPC error rejects only its call, without a retry or cool-down', async () => {
    const error = {
      code: -32603,
      message: 'Internal error',
      data: 'height 1 is not available, lowest height is 100',
    }
    const failingRequest = request()
    const { fetch, calls } = makeFetch(({ body }) =>
      okResponse(
        body.map(({ id }) =>
          id === failingRequest.id
            ? { jsonrpc: '2.0', id, error }
            : { jsonrpc: '2.0', id, result: { ok: true } }
        )
      )
    )
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
    })

    const failing = settled(client.execute(failingRequest))
    const ok = client.execute(request())
    await vi.runAllTimersAsync()

    expect(failing.status).toBe('rejected')
    expect(failing.value.message).toBe(JSON.stringify(error))
    expect((await ok).result).toEqual({ ok: true })
    expect(calls).toHaveLength(1)

    // The endpoint is not cooling down: the next batch goes to it too.
    const next = client.execute(request())
    await vi.runAllTimersAsync()
    await next
    expect(calls.map(({ url }) => url)).toEqual(['https://a', 'https://a'])
  })

  test('a call missing from the response rejects', async () => {
    const { fetch } = makeFetch(({ body }) =>
      okResponse([{ jsonrpc: '2.0', id: body[0].id, result: 1 }])
    )
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const answered = client.execute(request())
    const missing = settled(client.execute(request()))
    await vi.runAllTimersAsync()

    expect((await answered).result).toBe(1)
    expect(missing.status).toBe('rejected')
    expect(missing.value).toBeInstanceOf(Error)
  })
  test('an error without a request ID rejects every call with its message', async () => {
    const error = {
      code: -32700,
      message: 'Parse error',
      data: 'error unmarshaling request',
    }
    const { fetch, calls } = makeFetch(() =>
      okResponse({ jsonrpc: '2.0', id: null, error })
    )
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
    })

    const results = [
      settled(client.execute(request())),
      settled(client.execute(request())),
    ]
    await vi.runAllTimersAsync()

    expect(calls).toHaveLength(1)
    for (const result of results) {
      expect(result.status).toBe('rejected')
      expect(result.value.message).toBe(JSON.stringify(error))
    }
  })

  test('an error without a request ID does not override answered calls', async () => {
    const error = { code: -32600, message: 'Invalid Request' }
    const { fetch } = makeFetch(({ body }) =>
      okResponse([
        { jsonrpc: '2.0', id: body[0].id, result: 1 },
        { jsonrpc: '2.0', id: null, error },
      ])
    )
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const answered = client.execute(request())
    const unanswered = settled(client.execute(request()))
    await vi.runAllTimersAsync()

    expect((await answered).result).toBe(1)
    expect(unanswered.status).toBe('rejected')
    expect(unanswered.value.message).toBe(JSON.stringify(error))
  })
})

describe('retries', () => {
  test('429 then 200 on one endpoint resolves after the backoff with two sends', async () => {
    const { fetch, calls } = makeFetch(({ body }, index) =>
      index === 0 ? statusResponse(429) : echo(JSON.stringify(body))
    )
    // random() = 1 makes the jitter factor 1, so the cool-down is exactly
    // baseBackoffMs.
    const client = new ResilientRpcClient(['https://a'], {
      fetch,
      random: () => 1,
    })

    const result = settled(client.execute(request()))
    await vi.advanceTimersByTimeAsync(50)
    expect(calls).toHaveLength(1)

    // Nothing is sent during the 500 ms cool-down.
    await vi.advanceTimersByTimeAsync(499)
    expect(calls).toHaveLength(1)
    expect(result.status).toBe('pending')

    await vi.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(2)
    expect(calls[1].at - calls[0].at).toBe(500)
    expect(result.status).toBe('fulfilled')
  })

  test('Retry-After in seconds sets the cool-down', async () => {
    const { fetch, calls } = makeFetch(({ body }, index) =>
      index === 0
        ? statusResponse(429, { 'Retry-After': '2' })
        : echo(JSON.stringify(body))
    )
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const promise = client.execute(request())
    await vi.runAllTimersAsync()
    await promise
    expect(calls[1].at - calls[0].at).toBe(2000)
  })

  test('Retry-After as an HTTP date sets the cool-down', async () => {
    const { fetch, calls } = makeFetch(({ body }, index) =>
      index === 0
        ? statusResponse(429, {
            'Retry-After': new Date(Date.now() + 3000).toUTCString(),
          })
        : echo(JSON.stringify(body))
    )
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const promise = client.execute(request())
    await vi.runAllTimersAsync()
    await promise
    // The date has a resolution of one second; the request was sent 50 ms
    // after the start.
    expect(calls[1].at - calls[0].at).toBe(2950)
  })

  test('a huge Retry-After is capped at maxRetryAfterMs', async () => {
    const { fetch, calls } = makeFetch(({ body }, index) =>
      index === 0
        ? statusResponse(429, { 'Retry-After': '86400' })
        : echo(JSON.stringify(body))
    )
    const client = new ResilientRpcClient(['https://a'], {
      fetch,
      maxRetryAfterMs: 10_000,
    })

    const promise = client.execute(request())
    await vi.runAllTimersAsync()
    await promise
    expect(calls[1].at - calls[0].at).toBe(10_000)
  })

  test('without Retry-After the backoff has jitter between half and the full value', async () => {
    const { fetch, calls } = makeFetch(({ body }, index) =>
      index === 0 ? statusResponse(429) : echo(JSON.stringify(body))
    )
    const client = new ResilientRpcClient(['https://a'], {
      fetch,
      random: () => 0,
    })

    const promise = client.execute(request())
    await vi.runAllTimersAsync()
    await promise
    expect(calls[1].at - calls[0].at).toBe(250)
  })

  test('the backoff doubles per consecutive failure and resets after a success', async () => {
    const statuses = [429, 429, 429, 200, 429, 200]
    const { fetch, calls } = makeFetch(({ body }, index) =>
      statuses[index] === 200
        ? echo(JSON.stringify(body))
        : statusResponse(statuses[index])
    )
    const client = new ResilientRpcClient(['https://a'], {
      fetch,
      random: () => 1,
    })

    const first = client.execute(request())
    await vi.runAllTimersAsync()
    await first
    const second = client.execute(request())
    await vi.runAllTimersAsync()
    await second

    expect(calls).toHaveLength(6)
    const gaps = calls.slice(1).map((call, i) => call.at - calls[i].at)
    // 500, 1000, 2000 between the failed sends; after the success the next
    // batch waits 50 ms to be sent, and its retry waits 500 again.
    expect(gaps).toEqual([500, 1000, 2000, 50, 500])
  })

  test('the backoff is capped at maxBackoffMs', async () => {
    const { fetch, calls } = makeFetch(() => statusResponse(503))
    const client = new ResilientRpcClient(['https://a'], {
      fetch,
      random: () => 1,
      maxAttempts: 6,
      maxBackoffMs: 3000,
    })

    const result = settled(client.execute(request()))
    await vi.runAllTimersAsync()
    const gaps = calls.slice(1).map((call, i) => call.at - calls[i].at)
    expect(gaps).toEqual([500, 1000, 2000, 3000, 3000])
    expect(result.status).toBe('rejected')
  })

  test('a rate-limited batch fails over to the next endpoint without delay, and the primary is used again after its cool-down', async () => {
    const { fetch, calls } = makeFetch(({ url, body }, index) =>
      url === 'https://a' && index === 0
        ? statusResponse(429)
        : echo(JSON.stringify(body))
    )
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
      random: () => 1,
    })

    const first = client.execute(request())
    await vi.advanceTimersByTimeAsync(50)
    await first
    expect(calls.map(({ url }) => url)).toEqual(['https://a', 'https://b'])
    expect(calls[1].at).toBe(calls[0].at)

    // While A cools down, new batches go to B.
    const second = client.execute(request())
    await vi.advanceTimersByTimeAsync(50)
    await second
    expect(calls[2].url).toBe('https://b')

    // After A's cool-down, it is used again.
    await vi.advanceTimersByTimeAsync(500)
    const third = client.execute(request())
    await vi.advanceTimersByTimeAsync(50)
    await third
    expect(calls[3].url).toBe('https://a')
  })

  test('when every endpoint rate-limits, calls reject after maxAttempts sends', async () => {
    const { fetch, calls } = makeFetch(() => statusResponse(429))
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
      maxAttempts: 4,
    })

    const results = [
      settled(client.execute(request())),
      settled(client.execute(request())),
    ]
    await vi.runAllTimersAsync()

    expect(calls).toHaveLength(4)
    for (const result of results) {
      expect(result.status).toBe('rejected')
      expect(result.value.message).toContain('Bad status on response: 429')
    }

    // No further sends happen.
    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls).toHaveLength(4)
  })

  test.each([502, 503, 504])('%d is retried', async (status) => {
    const { fetch, calls } = makeFetch(({ body }, index) =>
      index === 0 ? statusResponse(status) : echo(JSON.stringify(body))
    )
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const result = settled(client.execute(request()))
    await vi.runAllTimersAsync()
    expect(calls).toHaveLength(2)
    expect(result.status).toBe('fulfilled')
  })

  test('a network error is retried', async () => {
    const { fetch, calls } = makeFetch(({ body }, index) => {
      if (index === 0) {
        throw new TypeError('Failed to fetch')
      }
      return echo(JSON.stringify(body))
    })
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const result = settled(client.execute(request()))
    await vi.runAllTimersAsync()
    expect(calls).toHaveLength(2)
    expect(result.status).toBe('fulfilled')
  })

  test('a network error that persists rejects with the original error', async () => {
    const { fetch } = makeFetch(() => {
      throw new TypeError('Failed to fetch')
    })
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const result = settled(client.execute(request()))
    await vi.runAllTimersAsync()
    expect(result.status).toBe('rejected')
    expect(result.value.message).toBe('Failed to fetch')
  })

  test('a request that never answers is aborted after requestTimeoutMs and retried', async () => {
    const signals: AbortSignal[] = []
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          signals.push(init.signal!)
          if (signals.length === 1) {
            // Never answers unless aborted.
            init.signal!.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError'))
            )
          } else {
            resolve(
              okResponse(
                JSON.parse(init.body as string).map(({ id }: Request) => ({
                  jsonrpc: '2.0',
                  id,
                  result: 'ok',
                }))
              )
            )
          }
        })
    )
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch: fetch as unknown as typeof globalThis.fetch,
      requestTimeoutMs: 1000,
    })

    const result = settled(client.execute(request()))
    await vi.advanceTimersByTimeAsync(50 + 999)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(result.status).toBe('pending')

    await vi.advanceTimersByTimeAsync(1)
    expect(signals[0].aborted).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1][0]).toBe('https://b')
    expect(result.status).toBe('fulfilled')
  })

  test('a request that keeps timing out rejects with a timeout error', async () => {
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal!.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError'))
          )
        })
    )
    const client = new ResilientRpcClient(['https://a'], {
      fetch: fetch as unknown as typeof globalThis.fetch,
      requestTimeoutMs: 1000,
      maxAttempts: 2,
    })

    const result = settled(client.execute(request()))
    await vi.runAllTimersAsync()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.status).toBe('rejected')
    expect(result.value.message).toBe('RPC request timed out after 1000 ms')
  })

  test('a response body that stalls is aborted after requestTimeoutMs and retried on the next endpoint', async () => {
    const signals: AbortSignal[] = []
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      signals.push(init.signal!)
      if (url === 'https://a') {
        // Headers arrive at once, but the body never does unless aborted.
        return {
          status: 200,
          headers: new Headers(),
          json: () =>
            new Promise((_resolve, reject) =>
              init.signal!.addEventListener('abort', () =>
                reject(new DOMException('aborted', 'AbortError'))
              )
            ),
        } as unknown as Response
      }
      return echo(init.body as string)
    })
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch: fetch as unknown as typeof globalThis.fetch,
      requestTimeoutMs: 1000,
    })

    const result = settled(client.execute(request()))
    await vi.advanceTimersByTimeAsync(50 + 999)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(result.status).toBe('pending')

    await vi.advanceTimersByTimeAsync(1)
    expect(signals[0].aborted).toBe(true)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://a',
      'https://b',
    ])
    expect(result.status).toBe('fulfilled')
  })

  test('a response body that ignores the abort still times out', async () => {
    const fetch = vi.fn(
      async () =>
        ({
          status: 200,
          headers: new Headers(),
          // Never settles, even when the request is aborted.
          json: () => new Promise(() => {}),
        }) as unknown as Response
    )
    const client = new ResilientRpcClient(['https://a'], {
      fetch: fetch as unknown as typeof globalThis.fetch,
      requestTimeoutMs: 1000,
      maxAttempts: 2,
    })

    const result = settled(client.execute(request()))
    await vi.runAllTimersAsync()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.status).toBe('rejected')
    expect(result.value.message).toBe('RPC request timed out after 1000 ms')
  })

  test('a 200 response that is not JSON fails over to the next endpoint and cools the endpoint down', async () => {
    const { fetch, calls } = makeFetch(({ url, body }) =>
      url === 'https://a'
        ? new Response('<html>Too busy</html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          })
        : echo(JSON.stringify(body))
    )
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
    })

    const first = settled(client.execute(request()))
    await vi.advanceTimersByTimeAsync(50)
    expect(first.status).toBe('fulfilled')
    expect(calls.map(({ url }) => url)).toEqual(['https://a', 'https://b'])

    // The first endpoint is cooling down, so the next batch skips it.
    const second = settled(client.execute(request()))
    await vi.advanceTimersByTimeAsync(50)
    expect(second.status).toBe('fulfilled')
    expect(calls.map(({ url }) => url)).toEqual([
      'https://a',
      'https://b',
      'https://b',
    ])
  })

  test('a 200 response that is never JSON rejects after maxAttempts sends', async () => {
    const { fetch, calls } = makeFetch(
      () => new Response('<html>Too busy</html>', { status: 200 })
    )
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
      maxAttempts: 3,
    })

    const result = settled(client.execute(request()))
    await vi.runAllTimersAsync()
    expect(calls).toHaveLength(3)
    expect(result.status).toBe('rejected')
    expect(result.value.message).toMatch(/^RPC response was not valid JSON: /)
  })

  test.each([400, 403, 500])('%d rejects at once', async (status) => {
    const { fetch, calls } = makeFetch(() => statusResponse(status))
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
    })

    const result = settled(client.execute(request()))
    await vi.runAllTimersAsync()
    expect(calls).toHaveLength(1)
    expect(result.status).toBe('rejected')
    expect(result.value.message).toBe(`Bad status on response: ${status}`)
  })
})

describe('broadcasts', () => {
  test('a broadcast is sent alone and immediately', async () => {
    const { fetch, calls } = makeFetch(({ body }) => echo(JSON.stringify(body)))
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const query = client.execute(request())
    const broadcast = client.execute(request('broadcast_tx_sync'))
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toHaveLength(1)
    expect(calls[0].body.map(({ method }) => method)).toEqual([
      'broadcast_tx_sync',
    ])

    await vi.runAllTimersAsync()
    await Promise.all([query, broadcast])
    expect(calls).toHaveLength(2)
    expect(calls[1].body.map(({ method }) => method)).toEqual(['abci_query'])
  })

  test('a broadcast is retried on 429', async () => {
    const { fetch, calls } = makeFetch(({ body }, index) =>
      index === 0 ? statusResponse(429) : echo(JSON.stringify(body))
    )
    const client = new ResilientRpcClient(['https://a'], { fetch })

    const result = settled(client.execute(request('broadcast_tx_sync')))
    await vi.runAllTimersAsync()
    expect(calls).toHaveLength(2)
    expect(result.status).toBe('fulfilled')
  })

  test('a broadcast is not retried on 502', async () => {
    const { fetch, calls } = makeFetch(() => statusResponse(502))
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
    })

    const result = settled(client.execute(request('broadcast_tx_sync')))
    await vi.runAllTimersAsync()
    expect(calls).toHaveLength(1)
    expect(result.status).toBe('rejected')
    expect(result.value.message).toBe('Bad status on response: 502')
  })

  test('a broadcast is not retried on a 200 response that is not JSON', async () => {
    const { fetch, calls } = makeFetch(
      () => new Response('<html>Too busy</html>', { status: 200 })
    )
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
    })

    const result = settled(client.execute(request('broadcast_tx_sync')))
    await vi.runAllTimersAsync()
    expect(calls).toHaveLength(1)
    expect(result.status).toBe('rejected')
    expect(result.value.message).toMatch(/^RPC response was not valid JSON: /)
  })

  test('a broadcast that never answers is aborted after requestTimeoutMs and not sent again', async () => {
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal!.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError'))
          )
        })
    )
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch: fetch as unknown as typeof globalThis.fetch,
      requestTimeoutMs: 1000,
    })

    const result = settled(client.execute(request('broadcast_tx_sync')))
    await vi.runAllTimersAsync()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(result.status).toBe('rejected')
  })

  test('a broadcast is not retried on a network error', async () => {
    const { fetch, calls } = makeFetch(() => {
      throw new TypeError('Failed to fetch')
    })
    const client = new ResilientRpcClient(['https://a', 'https://b'], {
      fetch,
    })

    const result = settled(client.execute(request('broadcast_tx_async')))
    await vi.runAllTimersAsync()
    expect(calls).toHaveLength(1)
    expect(result.status).toBe('rejected')
    expect(result.value.message).toBe('Failed to fetch')
  })
})

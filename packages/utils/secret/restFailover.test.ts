import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { EndpointPool } from '../rpc/EndpointPool'
import { SecretRestFailover, isTransientSecretRestError } from './restFailover'

const A = 'https://a.test'
const B = 'https://b.test'

// Cool-downs are exactly 100 ms, 200 ms, ... with random() = 1.
const makePool = (urls = [A, B]) =>
  new EndpointPool(urls, {
    baseBackoffMs: 100,
    maxBackoffMs: 1_000,
    random: () => 1,
  })

type StubClient = { url: string }

/**
 * A failover over stub clients that records which endpoint each run used.
 */
const makeFailover = (
  pool: EndpointPool,
  options: ConstructorParameters<typeof SecretRestFailover>[2] = {}
) => {
  const runs: string[] = []
  const failover = new SecretRestFailover<StubClient>(
    pool,
    (url) => ({ url }),
    options
  )
  const query = <T>(respond: (url: string, run: number) => T | Promise<T>) =>
    failover.query(async ({ url }) => {
      runs.push(url)
      return respond(url, runs.length)
    })
  return { failover, runs, query }
}

const rateLimitedHtml = () =>
  new SyntaxError(`Unexpected token '<', "<html><bod"... is not valid JSON`)

const outcome = <T>(promise: Promise<T>) =>
  promise.then(
    (value) => ({ value }),
    (error) => ({ error })
  )

describe('SecretRestFailover', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('only the first endpoint is used while it answers', async () => {
    const { runs, query } = makeFailover(makePool())
    for (let i = 0; i < 3; i++) {
      expect(await query((url) => url)).toBe(A)
    }
    expect(runs).toEqual([A, A, A])
  })

  test('fails over on a transient error, skips the endpoint while it cools down, then returns to it', async () => {
    const { runs, query } = makeFailover(makePool())

    expect(
      await query((url) => {
        if (url === A) throw rateLimitedHtml()
        return url
      })
    ).toBe(B)
    expect(runs).toEqual([A, B])

    // A is cooling down, so the next query starts at B.
    expect(await query((url) => url)).toBe(B)
    expect(runs).toEqual([A, B, B])

    // After the cool-down A is used again.
    await vi.advanceTimersByTimeAsync(100)
    expect(await query((url) => url)).toBe(A)
    expect(runs).toEqual([A, B, B, A])
  })

  test('a non-transient error is rethrown at once and the next endpoint is not used', async () => {
    const { runs, query } = makeFailover(makePool())
    const chainError = { code: 5, message: 'not found', details: [] }
    const result = await outcome(
      query(() => {
        throw chainError
      })
    )
    expect(result).toEqual({ error: chainError })
    expect((result as { error: unknown }).error).toBe(chainError)
    expect(runs).toEqual([A])

    // The endpoint answered, so it is not cooling down.
    expect(await query((url) => url)).toBe(A)
  })

  test('one endpoint: five runs, then the last error, unchanged', async () => {
    const { runs, query } = makeFailover(makePool([A]))
    const errors: unknown[] = []
    const result = outcome(
      query(() => {
        const error = { message: 'API rate limit exceeded' }
        errors.push(error)
        throw error
      })
    )
    await vi.runAllTimersAsync()
    const { error } = (await result) as { error: unknown }
    expect(runs).toEqual([A, A, A, A, A])
    expect(error).toBe(errors[4])
  })

  test('two failing endpoints: five runs in all, alternating as cool-downs allow', async () => {
    const { runs, query } = makeFailover(makePool())
    const result = outcome(
      query(() => {
        throw new TypeError('Failed to fetch')
      })
    )
    await vi.runAllTimersAsync()
    expect(await result).toEqual({ error: new TypeError('Failed to fetch') })
    expect(runs).toEqual([A, B, A, B, A])
  })

  test('a run that never settles moves on after requestTimeoutMs', async () => {
    const { runs, query } = makeFailover(makePool(), {
      requestTimeoutMs: 1_000,
    })
    const result = outcome(
      query((url) => (url === A ? new Promise<string>(() => {}) : url))
    )
    await vi.advanceTimersByTimeAsync(999)
    expect(runs).toEqual([A])
    await vi.advanceTimersByTimeAsync(1)
    expect(await result).toEqual({ value: B })
    expect(runs).toEqual([A, B])
  })

  test('rejects with a timeout error when every run times out', async () => {
    const { runs, query } = makeFailover(makePool(), {
      requestTimeoutMs: 1_000,
      maxAttempts: 3,
    })
    const result = outcome(query(() => new Promise<string>(() => {})))
    await vi.runAllTimersAsync()
    const { error } = (await result) as { error: Error }
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('REST request timed out after 1000 ms')
    expect(runs).toEqual([A, B, A])
  })

  test('failovers sharing a pool share cool-downs', async () => {
    const pool = makePool()
    const first = makeFailover(pool)
    const second = makeFailover(pool)

    await first.query((url) => {
      if (url === A) throw rateLimitedHtml()
      return url
    })
    expect(await second.query((url) => url)).toBe(B)
    expect(second.runs).toEqual([B])
  })

  test('rejects an invalid maxAttempts', () => {
    expect(() => makeFailover(makePool(), { maxAttempts: 0 })).toThrow(
      'maxAttempts must be a safe integer >= 1'
    )
  })
})

describe('isTransientSecretRestError', () => {
  test.each([
    ['an HTML or text body (SyntaxError)', rateLimitedHtml()],
    ['a network failure (TypeError)', new TypeError('Failed to fetch')],
    [
      'a node-fetch failure (FetchError)',
      Object.assign(new Error('request failed'), { name: 'FetchError' }),
    ],
    [
      'an aborted request (AbortError)',
      Object.assign(new Error('aborted'), { name: 'AbortError' }),
    ],
    [
      'a JSON rate limit body',
      { message: 'API rate limit exceeded' } as unknown,
    ],
    ['a JSON body with HTTP status 429 as code', { code: 429, message: 'x' }],
    ['a JSON body with an error field', { error: 'rate limited' }],
    ['a thrown string', 'oops'],
    [
      'a gateway DEADLINE_EXCEEDED',
      { code: 4, message: 'deadline', details: [] },
    ],
    [
      'a gateway RESOURCE_EXHAUSTED',
      { code: 8, message: 'exhausted', details: [] },
    ],
    [
      'a gateway UNAVAILABLE',
      { code: 14, message: 'connection error', details: [] },
    ],
  ])('%s is transient', (_, error) => {
    expect(isTransientSecretRestError(error)).toBe(true)
  })

  test.each([
    [
      'a gateway NOT_FOUND',
      { code: 5, message: 'not found: contract', details: [] } as unknown,
    ],
    ['a gateway UNKNOWN', { code: 2, message: 'chain error', details: [] }],
    ['a gateway INVALID_ARGUMENT', { code: 3, message: 'bad query' }],
    ['an application Error', new Error('No contract found')],
  ])('%s is not transient', (_, error) => {
    expect(isTransientSecretRestError(error)).toBe(false)
  })
})

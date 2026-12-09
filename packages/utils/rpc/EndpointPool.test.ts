import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { EndpointPool } from './EndpointPool'

const A = 'https://a.test'
const B = 'https://b.test'
const C = 'https://c.test'

// With random() = 1 the jitter factor is 0.5 + 1 / 2 = 1, so cool-downs are
// exactly the exponential backoff.
const makePool = (urls = [A, B, C]) =>
  new EndpointPool(urls, {
    baseBackoffMs: 100,
    maxBackoffMs: 1_000,
    maxRetryAfterMs: 5_000,
    random: () => 1,
  })

const settled = <T>(promise: Promise<T>) => {
  const state: { status: 'pending' | 'fulfilled'; value?: T } = {
    status: 'pending',
  }
  promise.then((value) => {
    state.status = 'fulfilled'
    state.value = value
  })
  return state
}

describe('EndpointPool', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('throws for an empty list', () => {
    expect(() => new EndpointPool([])).toThrow(
      'EndpointPool needs at least one endpoint.'
    )
  })

  test('keeps the list order and uses the first endpoint while it is healthy', async () => {
    const pool = makePool()
    expect(pool.urls).toEqual([A, B, C])
    expect((await pool.next()).url).toBe(A)
    pool.markSuccess(await pool.next())
    expect((await pool.next()).url).toBe(A)
  })

  test('skips a failed endpoint until its cool-down passes', async () => {
    const pool = makePool()
    pool.markFailure(await pool.next())
    expect((await pool.next()).url).toBe(B)

    await vi.advanceTimersByTimeAsync(99)
    expect((await pool.next()).url).toBe(B)

    await vi.advanceTimersByTimeAsync(1)
    expect((await pool.next()).url).toBe(A)
  })

  test('doubles the cool-down per consecutive failure up to maxBackoffMs, and markSuccess resets it', async () => {
    const pool = makePool([A, B])
    const a = await pool.next()

    const coolDowns: number[] = []
    for (let i = 0; i < 6; i++) {
      const start = Date.now()
      pool.markFailure(a)
      // B is next while A cools down.
      expect((await pool.next()).url).toBe(B)
      let waited = 0
      while ((await pool.next()).url !== A) {
        await vi.advanceTimersByTimeAsync(1)
        waited++
      }
      expect(Date.now() - start).toBe(waited)
      coolDowns.push(waited)
    }
    expect(coolDowns).toEqual([100, 200, 400, 800, 1_000, 1_000])

    pool.markSuccess(a)
    pool.markFailure(a)
    await vi.advanceTimersByTimeAsync(99)
    expect((await pool.next()).url).toBe(B)
    await vi.advanceTimersByTimeAsync(1)
    expect((await pool.next()).url).toBe(A)
  })

  test('applies jitter between half and all of the backoff', async () => {
    const pool = new EndpointPool([A, B], {
      baseBackoffMs: 100,
      random: () => 0,
    })
    pool.markFailure(await pool.next())
    await vi.advanceTimersByTimeAsync(49)
    expect((await pool.next()).url).toBe(B)
    await vi.advanceTimersByTimeAsync(1)
    expect((await pool.next()).url).toBe(A)
  })

  test('honours Retry-After in seconds, capped at maxRetryAfterMs', async () => {
    const pool = makePool([A, B])
    pool.markFailure(await pool.next(), '2')
    await vi.advanceTimersByTimeAsync(1_999)
    expect((await pool.next()).url).toBe(B)
    await vi.advanceTimersByTimeAsync(1)
    expect((await pool.next()).url).toBe(A)

    pool.markFailure(await pool.next(), '3600')
    await vi.advanceTimersByTimeAsync(4_999)
    expect((await pool.next()).url).toBe(B)
    await vi.advanceTimersByTimeAsync(1)
    expect((await pool.next()).url).toBe(A)
  })

  test('honours Retry-After as an HTTP date', async () => {
    const pool = makePool([A, B])
    pool.markFailure(
      await pool.next(),
      new Date(Date.now() + 3_000).toUTCString()
    )
    await vi.advanceTimersByTimeAsync(2_999)
    expect((await pool.next()).url).toBe(B)
    await vi.advanceTimersByTimeAsync(1)
    expect((await pool.next()).url).toBe(A)
  })

  test('ignores an unreadable Retry-After and uses the backoff', async () => {
    const pool = makePool([A, B])
    pool.markFailure(await pool.next(), 'soon')
    await vi.advanceTimersByTimeAsync(99)
    expect((await pool.next()).url).toBe(B)
    await vi.advanceTimersByTimeAsync(1)
    expect((await pool.next()).url).toBe(A)
  })

  test('waits for the earliest endpoint to recover when all are cooling down', async () => {
    const pool = makePool([A, B])
    const a = await pool.next()
    pool.markFailure(a, '3')
    const b = await pool.next()
    expect(b.url).toBe(B)
    pool.markFailure(b, '1')

    const result = settled(pool.next())
    await vi.advanceTimersByTimeAsync(999)
    expect(result.status).toBe('pending')
    await vi.advanceTimersByTimeAsync(1)
    expect(result.status).toBe('fulfilled')
    expect(result.value?.url).toBe(B)
  })

  test('accepts a handle with the same URL', async () => {
    const pool = makePool([A, B])
    pool.markFailure({ url: A })
    expect((await pool.next()).url).toBe(B)
    expect(() => pool.markFailure({ url: C })).toThrow(
      'Endpoint is not in this pool'
    )
  })
})

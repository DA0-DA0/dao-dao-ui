import type { NextApiRequest } from 'next'
import { beforeEach, describe, expect, test } from 'vitest'

import {
  UPLOAD_RATE_LIMIT_MAX_KEYS,
  _resetUploadRateLimit,
  consumeUploadRateLimit,
  getUploadClientAddress,
  normalizeUploadClientAddress,
} from './rateLimit'

beforeEach(() => {
  _resetUploadRateLimit()
})

describe('consumeUploadRateLimit', () => {
  test('allows the limit within a window and refuses the next request', () => {
    expect(consumeUploadRateLimit('a', 2, 60_000, 0).allowed).toBe(true)
    expect(consumeUploadRateLimit('a', 2, 60_000, 1_000).allowed).toBe(true)
    expect(consumeUploadRateLimit('a', 2, 60_000, 30_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 30,
    })
    // Rounds up and is at least one second.
    expect(consumeUploadRateLimit('a', 2, 60_000, 59_999)).toEqual({
      allowed: false,
      retryAfterSeconds: 1,
    })
  })

  test('starts a new window when the old one ends', () => {
    consumeUploadRateLimit('a', 1, 60_000, 0)
    expect(consumeUploadRateLimit('a', 1, 60_000, 59_000).allowed).toBe(false)
    expect(consumeUploadRateLimit('a', 1, 60_000, 60_000).allowed).toBe(true)
    expect(consumeUploadRateLimit('a', 1, 60_000, 61_000).allowed).toBe(false)
  })

  test('counts keys separately', () => {
    consumeUploadRateLimit('a', 1, 60_000, 0)
    expect(consumeUploadRateLimit('a', 1, 60_000, 0).allowed).toBe(false)
    expect(consumeUploadRateLimit('b', 1, 60_000, 0).allowed).toBe(true)
  })

  test('holds at most the key bound, dropping the oldest keys', () => {
    for (let i = 0; i < UPLOAD_RATE_LIMIT_MAX_KEYS; i++) {
      consumeUploadRateLimit(`key${i}`, 1, 60_000, 0)
    }
    expect(consumeUploadRateLimit('key0', 1, 60_000, 0).allowed).toBe(false)

    // A new key at the bound drops the oldest one, so its counter resets.
    expect(consumeUploadRateLimit('new', 1, 60_000, 0).allowed).toBe(true)
    expect(consumeUploadRateLimit('key0', 1, 60_000, 0).allowed).toBe(true)
    // A newer key is still counted.
    expect(
      consumeUploadRateLimit(
        `key${UPLOAD_RATE_LIMIT_MAX_KEYS - 1}`,
        1,
        60_000,
        0
      ).allowed
    ).toBe(false)
  })
})

describe('normalizeUploadClientAddress', () => {
  test('treats an IPv4-mapped IPv6 address as IPv4', () => {
    expect(normalizeUploadClientAddress('::ffff:203.0.113.7')).toBe(
      '203.0.113.7'
    )
    expect(normalizeUploadClientAddress(' 203.0.113.7:4321 ')).toBe(
      '203.0.113.7'
    )
  })

  test('reduces IPv6 addresses to their /64', () => {
    const a = normalizeUploadClientAddress('2001:db8:1:2:aaaa::1')
    const b = normalizeUploadClientAddress('2001:0DB8:0001:0002:bbbb:cccc:0:2')
    const c = normalizeUploadClientAddress('[2001:db8:1:2::3]:443')
    const neighbour = normalizeUploadClientAddress('2001:db8:1:3::1')
    expect(a).toBe('2001:db8:1:2::/64')
    expect(b).toBe(a)
    expect(c).toBe(a)
    expect(neighbour).not.toBe(a)
    expect(normalizeUploadClientAddress('::1')).toBe('0:0:0:0::/64')
  })
})

describe('getUploadClientAddress', () => {
  const req = (
    headers: Record<string, string | string[]>,
    remoteAddress?: string
  ) => ({ headers, socket: { remoteAddress } }) as unknown as NextApiRequest

  test('uses the last entry of the configured header', () => {
    expect(
      getUploadClientAddress(
        req({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7 ' }, '10.0.0.1'),
        'x-forwarded-for'
      )
    ).toBe('203.0.113.7')
    expect(
      getUploadClientAddress(
        req({ 'x-real-ip': ['1.1.1.1', '203.0.113.8'] }),
        'X-Real-IP'
      )
    ).toBe('203.0.113.8')
  })

  test('uses the connection address without a header setting or header', () => {
    const request = req({ 'x-forwarded-for': '1.1.1.1' }, '::ffff:10.0.0.1')
    expect(getUploadClientAddress(request)).toBe('10.0.0.1')
    expect(getUploadClientAddress(req({}, '10.0.0.2'), 'x-forwarded-for')).toBe(
      '10.0.0.2'
    )
  })

  test('falls back to a shared key with no address', () => {
    expect(getUploadClientAddress(req({}))).toBe('unknown')
  })
})

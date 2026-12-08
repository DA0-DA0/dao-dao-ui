import type { NextApiRequest } from 'next'

// Fixed-window upload counters held in the memory of this server process. They
// are exact on one long-lived Node.js process and per instance on serverless
// platforms, where each instance has its own memory. See DEPLOYMENT.md.
//
// Client addresses are kept in memory only and are never logged.

type Window = { count: number; resetAt: number }

/**
 * Most keys held at once. Under a flood of distinct addresses the earliest
 * counters are dropped (and so reset); the overall limit is the backstop.
 */
export const UPLOAD_RATE_LIMIT_MAX_KEYS = 10_000

const windows = new Map<string, Window>()

const makeRoom = (now: number) => {
  for (const [key, window] of windows) {
    if (now >= window.resetAt) {
      windows.delete(key)
    }
  }
  // Maps iterate in insertion order, so this drops the oldest keys first.
  for (const key of windows.keys()) {
    if (windows.size < UPLOAD_RATE_LIMIT_MAX_KEYS) {
      break
    }
    windows.delete(key)
  }
}

/**
 * Count one request against `key`. A request is allowed while fewer than
 * `limit` requests were counted in the current window; a refused request is
 * not counted.
 */
export const consumeUploadRateLimit = (
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now()
): { allowed: boolean; retryAfterSeconds: number } => {
  const window = windows.get(key)

  if (!window || now >= window.resetAt) {
    if (!window && windows.size >= UPLOAD_RATE_LIMIT_MAX_KEYS) {
      makeRoom(now)
    }
    // Delete first so a restarted window counts as newly inserted.
    windows.delete(key)
    windows.set(key, { count: 1, resetAt: now + windowMs })
    return { allowed: true, retryAfterSeconds: 0 }
  }

  if (window.count < limit) {
    window.count++
    return { allowed: true, retryAfterSeconds: 0 }
  }

  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((window.resetAt - now) / 1000)),
  }
}

/**
 * Normalise a client address so one client maps to one key: lower-case, strip
 * the IPv4-mapped IPv6 prefix, and reduce an IPv6 address to its /64 because
 * one IPv6 customer controls a whole /64.
 */
export const normalizeUploadClientAddress = (address: string): string => {
  let value = address.trim().toLowerCase()
  // Remove brackets and a port from `[::1]:1234`, and a zone from `fe80::1%eth0`.
  const bracketed = value.match(/^\[([^\]]+)\](?::\d+)?$/)
  if (bracketed) {
    value = bracketed[1]
  }
  value = value.replace(/%.*$/, '')

  if (value.startsWith('::ffff:') && value.slice(7).includes('.')) {
    return value.slice(7)
  }

  // IPv4, possibly with a port.
  const ipv4 = value.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/)
  if (ipv4) {
    return ipv4[1]
  }
  if (!value.includes(':')) {
    return value
  }

  // Expand `::` so the first four groups can be read.
  const [head, tail] = value.split('::', 2) as [string, string | undefined]
  const headGroups = head ? head.split(':') : []
  const tailGroups = tail ? tail.split(':') : []
  // An embedded IPv4 address in the last group counts as two groups.
  const groupCount = (groups: string[]) =>
    groups.reduce((count, group) => count + (group.includes('.') ? 2 : 1), 0)
  const groups =
    tail === undefined
      ? headGroups
      : [
          ...headGroups,
          ...Array(
            Math.max(0, 8 - groupCount(headGroups) - groupCount(tailGroups))
          ).fill('0'),
          ...tailGroups,
        ]

  return (
    groups
      .slice(0, 4)
      .map((group) => group.replace(/^0+(?=.)/, ''))
      .join(':') + '::/64'
  )
}

/**
 * The client address of an upload request. With `ipHeader` set, the last
 * comma-separated entry of that header is used: it is written by the proxy
 * nearest the app, while earlier entries come from the client. Otherwise, or
 * when the header is absent, the connection's address is used, and `unknown`
 * when there is none.
 */
export const getUploadClientAddress = (
  req: NextApiRequest,
  ipHeader?: string
): string => {
  if (ipHeader) {
    const raw = req.headers?.[ipHeader.toLowerCase()]
    const entry = [raw]
      .flat()
      .join(',')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .pop()
    if (entry) {
      return normalizeUploadClientAddress(entry)
    }
  }

  const remoteAddress = req.socket?.remoteAddress
  return remoteAddress ? normalizeUploadClientAddress(remoteAddress) : 'unknown'
}

/**
 * Clear every counter. For use in tests.
 */
export const _resetUploadRateLimit = () => {
  windows.clear()
}

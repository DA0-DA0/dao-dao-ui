import { createHash } from 'crypto'

import { fetchAuthenticated } from '../../pfpk/routes'
import { UploadAuthUnavailableError, UploadUnauthorizedError } from './types'

// Checks the profile service (PFPK) login token sent with an upload. Results
// are cached by a hash of the token, never by the token itself, and the token
// is never logged or returned.

const VALID_TTL_MS = 5 * 60 * 1000
const INVALID_TTL_MS = 60 * 1000
const MAX_CACHE_ENTRIES = 1000
const VERIFY_TIMEOUT_MS = 5000
const MAX_TOKEN_LENGTH = 4096

type CacheEntry = { uuid?: string; expiresAt: number }

const cache = new Map<string, CacheEntry>()

const setCache = (key: string, entry: CacheEntry) => {
  cache.delete(key)
  while (cache.size >= MAX_CACHE_ENTRIES) {
    // Maps iterate in insertion order, so this drops the oldest entry.
    cache.delete(cache.keys().next().value!)
  }
  cache.set(key, entry)
}

/**
 * Read the bearer token from an `Authorization` header value, or throw
 * `UploadUnauthorizedError`.
 */
export const readUploadBearerToken = (
  header: string | string[] | undefined
): string => {
  const match =
    typeof header === 'string' ? header.match(/^Bearer +(\S+)\s*$/i) : null
  if (!match || match[1].length > MAX_TOKEN_LENGTH) {
    throw new UploadUnauthorizedError()
  }
  return match[1]
}

/**
 * Resolve the profile UUID for a token issued for `audience`. Throws
 * `UploadUnauthorizedError` when the profile service rejects the token and
 * `UploadAuthUnavailableError` when it cannot be asked or answers unexpectedly,
 * so uploads fail closed while it is unreachable.
 */
export const verifyUploadToken = async (
  token: string,
  audience: string,
  now = Date.now()
): Promise<string> => {
  const key = createHash('sha256').update(`${audience}\n${token}`).digest('hex')

  const cached = cache.get(key)
  if (cached && now < cached.expiresAt) {
    if (cached.uuid) {
      return cached.uuid
    }
    throw new UploadUnauthorizedError()
  }

  let status: number
  let uuid: unknown
  try {
    const { response, body } = await fetchAuthenticated(token, {
      audience: [audience],
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    })
    status = response.status
    uuid = body?.uuid
  } catch {
    throw new UploadAuthUnavailableError()
  }

  if (status === 401 || status === 403) {
    setCache(key, { expiresAt: now + INVALID_TTL_MS })
    throw new UploadUnauthorizedError()
  }

  if (status !== 200 || typeof uuid !== 'string' || !uuid) {
    throw new UploadAuthUnavailableError()
  }

  setCache(key, { uuid, expiresAt: now + VALID_TTL_MS })
  return uuid
}

/**
 * Clear the token cache. For use in tests.
 */
export const _resetUploadTokenCache = () => {
  cache.clear()
}

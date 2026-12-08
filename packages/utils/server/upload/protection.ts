import type { NextApiRequest, NextApiResponse } from 'next'

import { PFPK_ENABLED, SITE_URL } from '../../constants/env'
import { isEnvDisabled, parseEnvString } from '../../constants/envParsers'
import { readUploadBearerToken, verifyUploadToken } from './auth'
import { mustResolveUploadProvider } from './provider'
import { consumeUploadRateLimit, getUploadClientAddress } from './rateLimit'
import {
  UploadAuthUnavailableError,
  UploadEnv,
  UploadProvider,
  UploadRateLimitedError,
  UploadUnauthorizedError,
  UploadsDisabledError,
} from './types'

/**
 * Optional protection for the upload routes, read from the `UPLOAD_AUTH` and
 * `UPLOAD_RATE_LIMIT_*` settings. Both parts are off when unset.
 */
export type UploadProtection = {
  /**
   * Require a profile service (PFPK) login token issued for `audience`, the
   * hostname of this site.
   */
  auth?: { type: 'pfpk'; audience: string }
  rateLimit?: {
    windowMs: number
    /**
     * Most requests per window from one client address, and from one profile
     * when `auth` is on.
     */
    max?: number
    /**
     * Most requests per window from everyone together, in this server process.
     */
    globalMax?: number
    /**
     * Header the client address is read from. Unset uses the connection's
     * address.
     */
    ipHeader?: string
  }
}

const DEFAULT_WINDOW_SECONDS = 600
const MAX_WINDOW_SECONDS = 86400

const getSiteHostname = (): string | undefined => {
  try {
    return new URL(SITE_URL).hostname || undefined
  } catch {
    return undefined
  }
}

/**
 * Read the upload protection settings. An invalid value logs an error naming
 * the variable (never its value) and throws `UploadsDisabledError`, so a typo
 * turns uploads off instead of leaving them unprotected.
 */
export const resolveUploadProtection = (
  env: UploadEnv = process.env as UploadEnv
): UploadProtection => {
  const invalid = (reason: string): never => {
    console.error(`Uploads are off: ${reason}`)
    throw new UploadsDisabledError()
  }

  const protection: UploadProtection = {}

  // Authentication.
  const auth = parseEnvString(env.UPLOAD_AUTH)
  if (auth !== undefined && !isEnvDisabled(auth)) {
    if (auth.toLowerCase() !== 'pfpk') {
      invalid('UPLOAD_AUTH must be pfpk or none.')
    }
    if (!PFPK_ENABLED) {
      invalid(
        'UPLOAD_AUTH=pfpk requires the profile service (NEXT_PUBLIC_PFPK_API_BASE).'
      )
    }
    const audience = getSiteHostname()
    if (!audience) {
      invalid('UPLOAD_AUTH=pfpk requires NEXT_PUBLIC_SITE_URL to be a URL.')
    }
    protection.auth = { type: 'pfpk', audience: audience! }
  }

  // Rate limits.
  const parseMax = (
    name: 'UPLOAD_RATE_LIMIT_MAX' | 'UPLOAD_RATE_LIMIT_GLOBAL_MAX'
  ): number | undefined => {
    const value = parseEnvString(env[name])
    if (value === undefined || isEnvDisabled(value)) {
      return undefined
    }
    const number = Number(value)
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) {
      invalid(`${name} must be a positive integer or none.`)
    }
    return number
  }
  const max = parseMax('UPLOAD_RATE_LIMIT_MAX')
  const globalMax = parseMax('UPLOAD_RATE_LIMIT_GLOBAL_MAX')

  const windowValue = parseEnvString(env.UPLOAD_RATE_LIMIT_WINDOW_SECONDS)
  let windowSeconds = DEFAULT_WINDOW_SECONDS
  if (windowValue !== undefined) {
    windowSeconds = Number(windowValue)
    if (
      !/^\d+$/.test(windowValue) ||
      windowSeconds < 1 ||
      windowSeconds > MAX_WINDOW_SECONDS
    ) {
      invalid(
        `UPLOAD_RATE_LIMIT_WINDOW_SECONDS must be an integer from 1 to ${MAX_WINDOW_SECONDS}.`
      )
    }
  }

  const headerValue = parseEnvString(env.UPLOAD_RATE_LIMIT_IP_HEADER)
  let ipHeader: string | undefined
  if (headerValue === undefined) {
    // Vercel overwrites x-forwarded-for with the client's address.
    ipHeader = env.VERCEL === '1' ? 'x-forwarded-for' : undefined
  } else if (!isEnvDisabled(headerValue)) {
    if (!/^[A-Za-z0-9-]+$/.test(headerValue)) {
      invalid('UPLOAD_RATE_LIMIT_IP_HEADER must be a header name or none.')
    }
    ipHeader = headerValue.toLowerCase()
  }

  if (max !== undefined || globalMax !== undefined) {
    protection.rateLimit = {
      windowMs: windowSeconds * 1000,
      ...(max !== undefined && { max }),
      ...(globalMax !== undefined && { globalMax }),
      ...(ipHeader && { ipHeader }),
    }
  }

  return protection
}

const consume = (key: string, limit: number, windowMs: number) => {
  const { allowed, retryAfterSeconds } = consumeUploadRateLimit(
    key,
    limit,
    windowMs
  )
  if (!allowed) {
    throw new UploadRateLimitedError(retryAfterSeconds)
  }
}

/**
 * Check storage, the rate limits and the login for one upload request, in
 * that order, and return the storage provider. When no protection is set, the
 * request is not read at all, so the route behaves exactly as without this
 * check.
 *
 * The client address is limited before the login is checked so a flood of bad
 * tokens is slowed before it reaches the profile service. The overall limit is
 * checked last so refused requests do not use up everyone's budget.
 */
export const authorizeUpload = async (
  req: NextApiRequest,
  env: UploadEnv = process.env as UploadEnv
): Promise<{ provider: UploadProvider; profileUuid?: string }> => {
  const provider = mustResolveUploadProvider(env)
  const { auth, rateLimit } = resolveUploadProtection(env)
  if (!auth && !rateLimit) {
    return { provider }
  }

  if (rateLimit?.max) {
    consume(
      `ip:${getUploadClientAddress(req, rateLimit.ipHeader)}`,
      rateLimit.max,
      rateLimit.windowMs
    )
  }

  let profileUuid: string | undefined
  if (auth) {
    const token = readUploadBearerToken(req.headers?.authorization)
    profileUuid = await verifyUploadToken(token, auth.audience)
  }

  if (rateLimit?.max && profileUuid) {
    consume(`profile:${profileUuid}`, rateLimit.max, rateLimit.windowMs)
  }

  if (rateLimit?.globalMax) {
    consume('global', rateLimit.globalMax, rateLimit.windowMs)
  }

  return { provider, profileUuid }
}

/**
 * Map an upload route error to its HTTP status, headers and JSON body. Missing
 * storage is a 503 with code `uploads_disabled`; every other error not listed
 * here keeps the 400 status and body the routes have always returned.
 */
export const getUploadErrorResponse = (
  err: unknown
): {
  status: number
  body: Record<string, unknown>
  headers?: Record<string, string>
} => {
  if (err instanceof UploadsDisabledError) {
    return {
      status: 503,
      body: { error: err.message, code: 'uploads_disabled' },
    }
  }
  if (err instanceof UploadRateLimitedError) {
    return {
      status: 429,
      body: { error: err.message, code: 'upload_rate_limited' },
      headers: { 'Retry-After': String(err.retryAfterSeconds) },
    }
  }
  if (err instanceof UploadUnauthorizedError) {
    return {
      status: 401,
      body: { error: err.message, code: 'upload_unauthorized' },
      headers: { 'WWW-Authenticate': 'Bearer' },
    }
  }
  if (err instanceof UploadAuthUnavailableError) {
    return {
      status: 503,
      body: { error: err.message, code: 'upload_auth_unavailable' },
    }
  }
  return {
    status: 400,
    body: { error: err instanceof Error ? err.message : err },
  }
}

/**
 * Send the response for an upload route error.
 */
export const sendUploadError = (res: NextApiResponse, err: unknown) => {
  const { status, body, headers } = getUploadErrorResponse(err)
  for (const [name, value] of Object.entries(headers ?? {})) {
    res.setHeader(name, value)
  }
  res.status(status).json(body)
}

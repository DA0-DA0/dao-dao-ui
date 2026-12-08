import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { _resetUploadTokenCache, verifyUploadToken } from './auth'
import { UploadAuthUnavailableError, UploadUnauthorizedError } from './types'

const AUDIENCE = 'dao.example.com'

const mockAuthResponse = (status: number, body: string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status }))
  )

beforeEach(() => {
  _resetUploadTokenCache()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('verifyUploadToken', () => {
  test('returns the profile UUID for a valid token', async () => {
    mockAuthResponse(200, JSON.stringify({ uuid: 'profile-1' }))
    await expect(verifyUploadToken('token', AUDIENCE)).resolves.toBe(
      'profile-1'
    )
  })

  test('reports a JSON 401 as unauthorized', async () => {
    mockAuthResponse(401, JSON.stringify({ error: 'Invalid token.' }))
    await expect(verifyUploadToken('token', AUDIENCE)).rejects.toBeInstanceOf(
      UploadUnauthorizedError
    )
  })

  test('reports a 401 with a non-JSON body as unauthorized', async () => {
    mockAuthResponse(401, 'Unauthorized')
    await expect(verifyUploadToken('token', AUDIENCE)).rejects.toBeInstanceOf(
      UploadUnauthorizedError
    )
  })

  test('reports a 401 with an empty body as unauthorized', async () => {
    mockAuthResponse(401, '')
    await expect(verifyUploadToken('token', AUDIENCE)).rejects.toBeInstanceOf(
      UploadUnauthorizedError
    )
  })

  test('reports a 5xx as unavailable, with or without a JSON body', async () => {
    mockAuthResponse(502, '<html>Bad Gateway</html>')
    await expect(verifyUploadToken('token', AUDIENCE)).rejects.toBeInstanceOf(
      UploadAuthUnavailableError
    )

    mockAuthResponse(500, JSON.stringify({ error: 'Internal error.' }))
    await expect(
      verifyUploadToken('another-token', AUDIENCE)
    ).rejects.toBeInstanceOf(UploadAuthUnavailableError)
  })

  test('reports a network failure as unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      })
    )
    await expect(verifyUploadToken('token', AUDIENCE)).rejects.toBeInstanceOf(
      UploadAuthUnavailableError
    )
  })
})

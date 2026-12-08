import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  UploadLoginRequiredError,
  _resetUploadStatus,
  fetchUploadStatus,
  setUploadAuthorizer,
  uploadFetch,
} from './upload'

const stubFetch = (impl: () => Promise<Response>) => {
  const fetchMock = vi.fn(impl)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  _resetUploadStatus()
  setUploadAuthorizer(undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchUploadStatus', () => {
  test('returns the status and caches it for the page load', async () => {
    const fetchMock = stubFetch(
      async () => new Response(JSON.stringify({ enabled: false }))
    )
    await expect(fetchUploadStatus()).resolves.toEqual({ enabled: false })
    await expect(fetchUploadStatus()).resolves.toEqual({ enabled: false })
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledWith('/api/uploadStatus')
  })

  test('assumes enabled on a network error and retries next time', async () => {
    const fetchMock = stubFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(fetchUploadStatus()).resolves.toEqual({ enabled: true })
    await expect(fetchUploadStatus()).resolves.toEqual({ enabled: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test('assumes enabled when the route is missing', async () => {
    stubFetch(async () => new Response('Not found', { status: 404 }))
    await expect(fetchUploadStatus()).resolves.toEqual({ enabled: true })
  })
})

describe('fetchUploadStatus with a login requirement', () => {
  test('returns the login requirement', async () => {
    stubFetch(
      async () =>
        new Response(
          JSON.stringify({
            enabled: true,
            auth: { type: 'pfpk', audience: 'dao.example.com' },
          })
        )
    )
    await expect(fetchUploadStatus()).resolves.toEqual({
      enabled: true,
      auth: { type: 'pfpk', audience: 'dao.example.com' },
    })
  })

  test.each([
    { type: 'jwt', audience: 'dao.example.com' },
    { type: 'pfpk', audience: '' },
    { type: 'pfpk' },
    'pfpk',
    null,
  ])('ignores an unknown login requirement %j', async (auth) => {
    stubFetch(async () => new Response(JSON.stringify({ enabled: true, auth })))
    await expect(fetchUploadStatus()).resolves.toEqual({ enabled: true })
  })
})

describe('uploadFetch', () => {
  const statusResponse = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200 })

  test('without a login requirement, sends exactly the given request', async () => {
    const authorizer = vi.fn(async () => 'token')
    setUploadAuthorizer(authorizer)
    const uploadResponse = new Response('{}')
    const fetchMock = vi.fn(async (url: string) =>
      url === '/api/uploadStatus'
        ? statusResponse({ enabled: true })
        : uploadResponse
    )
    vi.stubGlobal('fetch', fetchMock)

    const init = { method: 'POST', body: 'data' }
    await expect(uploadFetch('/api/uploadJson', init)).resolves.toBe(
      uploadResponse
    )
    expect(fetchMock).toHaveBeenLastCalledWith('/api/uploadJson', init)
    expect(authorizer).not.toHaveBeenCalled()
  })

  test('with a login requirement, adds the bearer token', async () => {
    const authorizer = vi.fn(async () => 'login-token')
    setUploadAuthorizer(authorizer)
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url === '/api/uploadStatus'
        ? statusResponse({
            enabled: true,
            auth: { type: 'pfpk', audience: 'dao.example.com' },
          })
        : new Response('{}')
    )
    vi.stubGlobal('fetch', fetchMock)

    await uploadFetch('/api/uploadJson', {
      method: 'POST',
      body: 'data',
      headers: { 'Content-Type': 'application/json' },
    })
    expect(authorizer).toHaveBeenCalledWith(
      { type: 'pfpk', audience: 'dao.example.com' },
      { interactive: true }
    )
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('/api/uploadJson')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe('data')
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe('Bearer login-token')
    expect(headers.get('Content-Type')).toBe('application/json')

    await uploadFetch('/api/uploadJson', {}, { interactive: false })
    expect(authorizer).toHaveBeenLastCalledWith(
      { type: 'pfpk', audience: 'dao.example.com' },
      { interactive: false }
    )
  })

  test('with a login requirement and no authorizer, throws without uploading', async () => {
    const fetchMock = vi.fn(async () =>
      statusResponse({
        enabled: true,
        auth: { type: 'pfpk', audience: 'dao.example.com' },
      })
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(uploadFetch('/api/uploadJson', {})).rejects.toBeInstanceOf(
      UploadLoginRequiredError
    )
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})

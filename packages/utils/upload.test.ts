import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { _resetUploadStatus, fetchUploadStatus } from './upload'

const stubFetch = (impl: () => Promise<Response>) => {
  const fetchMock = vi.fn(impl)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  _resetUploadStatus()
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

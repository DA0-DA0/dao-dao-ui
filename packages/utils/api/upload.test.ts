import type { NextApiRequest, NextApiResponse } from 'next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import uploadFile from './uploadFile'
import uploadImage from './uploadImage'
import uploadJson from './uploadJson'
import uploadNft from './uploadNft'
import uploadStatus from './uploadStatus'

const makeRes = () => {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      res.statusCode = code
      return res
    },
    json(body: unknown) {
      res.body = body
      return res
    },
    setHeader(name: string, value: string) {
      res.headers[name] = value
      return res
    },
  }
  return res
}

const call = async (
  handler: (req: NextApiRequest, res: NextApiResponse) => unknown,
  req: Partial<NextApiRequest>
) => {
  const res = makeRes()
  await handler(req as NextApiRequest, res as unknown as NextApiResponse)
  return res
}

const UPLOAD_VARIABLES = [
  'UPLOAD_PROVIDER',
  'FILEBASE_ACCESS_KEY_ID',
  'FILEBASE_SECRET_ACCESS_KEY',
  'FILEBASE_BUCKET',
  'UPLOAD_PINATA_JWT',
]

beforeEach(() => {
  for (const name of UPLOAD_VARIABLES) {
    vi.stubEnv(name, '')
  }
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('with no storage configured', () => {
  test.each([
    ['uploadFile', uploadFile],
    ['uploadImage', uploadImage],
    ['uploadNft', uploadNft],
    ['uploadJson', uploadJson],
  ])('%s answers 503 without reading the upload', async (_name, handler) => {
    // A request that would fail if the form parser read it.
    const req = { method: 'POST', body: { a: 1 } }
    const res = await call(handler, req)
    expect(res.statusCode).toBe(503)
    expect(res.body).toEqual({
      error: 'File uploads are not configured on this deployment.',
      code: 'uploads_disabled',
    })
  })

  test('uploadStatus reports uploads as off', async () => {
    const res = await call(uploadStatus, { method: 'GET' })
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ enabled: false })
  })
})

describe('with storage configured', () => {
  beforeEach(() => {
    vi.stubEnv('UPLOAD_PROVIDER', 'pinata')
    vi.stubEnv('UPLOAD_PINATA_JWT', 'jwt')
  })

  test('uploadJson uploads through the provider and returns the CID', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: { cid: 'bafyjsoncid' } }), {
          status: 200,
        })
    )
    vi.stubGlobal('fetch', fetchMock)

    const res = await call(uploadJson, { method: 'POST', body: { a: 1 } })
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ cid: 'bafyjsoncid' })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  test('a provider error keeps the 400 response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 500 }))
    )
    const res = await call(uploadJson, { method: 'POST', body: { a: 1 } })
    expect(res.statusCode).toBe(400)
    expect(res.body).toEqual({ error: 'Pinata upload failed with status 500.' })
  })

  test('uploadStatus reports uploads as on', async () => {
    const res = await call(uploadStatus, { method: 'GET' })
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ enabled: true })
  })

  test('Filebase settings alone turn uploads on', async () => {
    vi.stubEnv('UPLOAD_PROVIDER', '')
    vi.stubEnv('FILEBASE_ACCESS_KEY_ID', 'key')
    vi.stubEnv('FILEBASE_SECRET_ACCESS_KEY', 'secret')
    vi.stubEnv('FILEBASE_BUCKET', 'bucket')
    const res = await call(uploadStatus, { method: 'GET' })
    expect(res.body).toEqual({ enabled: true })
  })
})

test('uploadStatus rejects other methods', async () => {
  const res = await call(uploadStatus, { method: 'POST' })
  expect(res.statusCode).toBe(405)
  expect(res.headers.Allow).toBe('GET')
})

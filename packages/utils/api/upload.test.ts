import type { NextApiRequest, NextApiResponse } from 'next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { _resetUploadRateLimit, _resetUploadTokenCache } from '../server'
import uploadFile from './uploadFile'
import uploadImage from './uploadImage'
import uploadJson from './uploadJson'
import uploadNft from './uploadNft'
import uploadStatus from './uploadStatus'

// The profile service and site settings are read at module load, so they are
// mocked with values each test can change.
const env = vi.hoisted(() => ({
  pfpkEnabled: true,
  siteUrl: 'https://dao.example.com',
}))
vi.mock('../constants/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../constants/env')>()),
  get PFPK_API_BASE() {
    return 'https://pfpk.example.com'
  },
  get PFPK_ENABLED() {
    return env.pfpkEnabled
  },
  get SITE_URL() {
    return env.siteUrl
  },
}))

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
  'UPLOAD_AUTH',
  'UPLOAD_RATE_LIMIT_MAX',
  'UPLOAD_RATE_LIMIT_GLOBAL_MAX',
  'UPLOAD_RATE_LIMIT_WINDOW_SECONDS',
  'UPLOAD_RATE_LIMIT_IP_HEADER',
  'VERCEL',
]

beforeEach(() => {
  for (const name of UPLOAD_VARIABLES) {
    vi.stubEnv(name, '')
  }
  env.pfpkEnabled = true
  env.siteUrl = 'https://dao.example.com'
  _resetUploadRateLimit()
  _resetUploadTokenCache()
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

// Upload protection (UPLOAD_AUTH and UPLOAD_RATE_LIMIT_*).

const PFPK_AUTH_URL = 'https://pfpk.example.com/auth?audience=dao.example.com'

const ROUTES = [
  ['uploadFile', uploadFile],
  ['uploadImage', uploadImage],
  ['uploadNft', uploadNft],
  ['uploadJson', uploadJson],
] as const

/**
 * Stub `fetch` for the profile service and Pinata. `pfpk` answers the login
 * check; Pinata always stores the upload.
 */
const stubServices = (
  pfpk: (token: string | null) => Response | Promise<Response> = () =>
    new Response(JSON.stringify({ uuid: 'profile-1' }), { status: 200 })
) => {
  const pfpkCalls: { url: string; token: string | null }[] = []
  const storageCalls: string[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://pfpk.example.com/')) {
      const token =
        new Headers(init?.headers)
          .get('Authorization')
          ?.replace(/^Bearer /, '') ?? null
      pfpkCalls.push({ url, token })
      return pfpk(token)
    }
    storageCalls.push(url)
    return new Response(JSON.stringify({ data: { cid: 'bafyjsoncid' } }), {
      status: 200,
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { pfpkCalls, storageCalls }
}

const jsonUpload = (
  headers: Record<string, string> = {},
  remoteAddress = '203.0.113.1'
): Partial<NextApiRequest> =>
  ({
    method: 'POST',
    body: { a: 1 },
    headers,
    socket: { remoteAddress },
  }) as unknown as Partial<NextApiRequest>

describe('upload protection', () => {
  beforeEach(() => {
    vi.stubEnv('UPLOAD_PROVIDER', 'pinata')
    vi.stubEnv('UPLOAD_PINATA_JWT', 'jwt')
  })

  describe('with no protection set', () => {
    test('a request with no headers is stored and the profile service is not called', async () => {
      const { pfpkCalls, storageCalls } = stubServices()
      const res = await call(uploadJson, { method: 'POST', body: { a: 1 } })
      expect(res.statusCode).toBe(200)
      expect(res.body).toEqual({ cid: 'bafyjsoncid' })
      expect(res.headers).toEqual({})
      expect(pfpkCalls).toHaveLength(0)
      expect(storageCalls).toHaveLength(1)
    })

    test('the protection settings set to none keep uploads as they are', async () => {
      vi.stubEnv('UPLOAD_AUTH', 'none')
      vi.stubEnv('UPLOAD_RATE_LIMIT_MAX', 'none')
      vi.stubEnv('UPLOAD_RATE_LIMIT_GLOBAL_MAX', 'none')
      const { pfpkCalls } = stubServices()
      for (let i = 0; i < 5; i++) {
        const res = await call(uploadJson, { method: 'POST', body: { a: 1 } })
        expect(res.statusCode).toBe(200)
      }
      expect(pfpkCalls).toHaveLength(0)
      const status = await call(uploadStatus, { method: 'GET' })
      expect(status.body).toEqual({ enabled: true })
    })
  })

  describe('with UPLOAD_AUTH=pfpk', () => {
    beforeEach(() => {
      vi.stubEnv('UPLOAD_AUTH', 'pfpk')
    })

    test.each(ROUTES)(
      '%s answers 401 without a login and does not store anything',
      async (_name, handler) => {
        const { pfpkCalls, storageCalls } = stubServices()
        // The body would fail the form parser if it were read.
        const res = await call(handler, jsonUpload())
        expect(res.statusCode).toBe(401)
        expect(res.body).toEqual({
          error: 'Log in with your wallet to upload files.',
          code: 'upload_unauthorized',
        })
        expect(res.headers['WWW-Authenticate']).toBe('Bearer')
        expect(pfpkCalls).toHaveLength(0)
        expect(storageCalls).toHaveLength(0)
      }
    )

    test('a malformed Authorization header is refused without calling the profile service', async () => {
      const { pfpkCalls } = stubServices()
      for (const authorization of [
        'Basic abc',
        'Bearer ',
        `Bearer ${'a'.repeat(4097)}`,
      ]) {
        const res = await call(uploadJson, jsonUpload({ authorization }))
        expect(res.statusCode).toBe(401)
      }
      expect(pfpkCalls).toHaveLength(0)
    })

    test('a token the profile service rejects answers 401', async () => {
      const { pfpkCalls, storageCalls } = stubServices(
        () =>
          new Response(JSON.stringify({ error: 'Invalid token.' }), {
            status: 401,
          })
      )
      const res = await call(
        uploadJson,
        jsonUpload({ authorization: 'Bearer bad-token' })
      )
      expect(res.statusCode).toBe(401)
      expect((res.body as any).code).toBe('upload_unauthorized')
      expect(pfpkCalls).toEqual([{ url: PFPK_AUTH_URL, token: 'bad-token' }])
      expect(storageCalls).toHaveLength(0)
    })

    test('a valid login is stored, and checked once for repeated uploads', async () => {
      const { pfpkCalls, storageCalls } = stubServices()
      const first = await call(
        uploadJson,
        jsonUpload({ authorization: 'Bearer good-token' })
      )
      expect(first.statusCode).toBe(200)
      expect(first.body).toEqual({ cid: 'bafyjsoncid' })
      expect(pfpkCalls).toEqual([{ url: PFPK_AUTH_URL, token: 'good-token' }])

      const second = await call(
        uploadJson,
        jsonUpload({ authorization: 'Bearer good-token' })
      )
      expect(second.statusCode).toBe(200)
      expect(pfpkCalls).toHaveLength(1)
      expect(storageCalls).toHaveLength(2)
    })

    test.each([
      ['answers 500', () => new Response('{}', { status: 500 })],
      [
        'answers 200 without a profile',
        () => new Response(JSON.stringify({}), { status: 200 }),
      ],
      [
        'cannot be reached',
        () => Promise.reject(new TypeError('fetch failed')),
      ],
    ])(
      'answers 503 when the profile service %s, without caching',
      async (_name, pfpk) => {
        const { pfpkCalls, storageCalls } = stubServices(pfpk)
        for (let i = 0; i < 2; i++) {
          const res = await call(
            uploadJson,
            jsonUpload({ authorization: 'Bearer good-token' })
          )
          expect(res.statusCode).toBe(503)
          expect(res.body).toEqual({
            error: 'Could not verify your login right now. Try again shortly.',
            code: 'upload_auth_unavailable',
          })
        }
        expect(pfpkCalls).toHaveLength(2)
        expect(storageCalls).toHaveLength(0)
      }
    )

    test('uploadStatus reports the login uploads need', async () => {
      const res = await call(uploadStatus, { method: 'GET' })
      expect(res.body).toEqual({
        enabled: true,
        auth: { type: 'pfpk', audience: 'dao.example.com' },
      })
    })
  })

  describe('with UPLOAD_RATE_LIMIT_MAX', () => {
    beforeEach(() => {
      vi.stubEnv('UPLOAD_RATE_LIMIT_MAX', '2')
      vi.stubEnv('UPLOAD_RATE_LIMIT_WINDOW_SECONDS', '60')
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    test('limits one address per window', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      const { storageCalls } = stubServices()

      for (let i = 0; i < 2; i++) {
        expect((await call(uploadJson, jsonUpload())).statusCode).toBe(200)
      }
      const limited = await call(uploadJson, jsonUpload())
      expect(limited.statusCode).toBe(429)
      expect(limited.body).toEqual({
        error: 'Too many uploads. Try again in 1 minute.',
        code: 'upload_rate_limited',
      })
      expect(limited.headers['Retry-After']).toBe('60')
      expect(storageCalls).toHaveLength(2)

      // Another address has its own budget.
      expect(
        (await call(uploadJson, jsonUpload({}, '203.0.113.2'))).statusCode
      ).toBe(200)

      // The first address can upload again once the window ends.
      vi.advanceTimersByTime(60_000)
      expect((await call(uploadJson, jsonUpload())).statusCode).toBe(200)
    })

    test.each(ROUTES)(
      '%s answers 429 over the limit',
      async (_name, handler) => {
        stubServices()
        vi.stubEnv('UPLOAD_RATE_LIMIT_MAX', '1')
        await call(handler, jsonUpload())
        const res = await call(handler, jsonUpload())
        expect(res.statusCode).toBe(429)
        expect((res.body as any).code).toBe('upload_rate_limited')
        expect(Number(res.headers['Retry-After'])).toBeGreaterThan(0)
      }
    )

    test('reads the address from the configured header, and x-forwarded-for on Vercel', async () => {
      stubServices()
      vi.stubEnv('VERCEL', '1')
      const forwarded = (ip: string) =>
        jsonUpload({ 'x-forwarded-for': `198.51.100.9, ${ip}` }, '10.0.0.1')
      await call(uploadJson, forwarded('203.0.113.5'))
      await call(uploadJson, forwarded('203.0.113.5'))
      expect(
        (await call(uploadJson, forwarded('203.0.113.5'))).statusCode
      ).toBe(429)
      expect(
        (await call(uploadJson, forwarded('203.0.113.6'))).statusCode
      ).toBe(200)

      // `none` uses the connection's address even on Vercel.
      vi.stubEnv('UPLOAD_RATE_LIMIT_IP_HEADER', 'none')
      _resetUploadRateLimit()
      await call(uploadJson, forwarded('203.0.113.7'))
      await call(uploadJson, forwarded('203.0.113.8'))
      expect(
        (await call(uploadJson, forwarded('203.0.113.9'))).statusCode
      ).toBe(429)
    })

    test('with UPLOAD_AUTH=pfpk, limits one profile across addresses', async () => {
      vi.stubEnv('UPLOAD_AUTH', 'pfpk')
      stubServices()
      const login = { authorization: 'Bearer good-token' }
      expect(
        (await call(uploadJson, jsonUpload(login, '203.0.113.1'))).statusCode
      ).toBe(200)
      expect(
        (await call(uploadJson, jsonUpload(login, '203.0.113.2'))).statusCode
      ).toBe(200)
      const limited = await call(uploadJson, jsonUpload(login, '203.0.113.3'))
      expect(limited.statusCode).toBe(429)
    })

    test('limits an address before checking its login', async () => {
      vi.stubEnv('UPLOAD_AUTH', 'pfpk')
      const { pfpkCalls } = stubServices(
        () => new Response('{}', { status: 401 })
      )
      for (let i = 0; i < 2; i++) {
        await call(
          uploadJson,
          jsonUpload({ authorization: `Bearer bad-token-${i}` })
        )
      }
      const res = await call(
        uploadJson,
        jsonUpload({ authorization: 'Bearer bad-token-3' })
      )
      expect(res.statusCode).toBe(429)
      expect(pfpkCalls).toHaveLength(2)
    })
  })

  describe('with UPLOAD_RATE_LIMIT_GLOBAL_MAX', () => {
    beforeEach(() => {
      vi.stubEnv('UPLOAD_RATE_LIMIT_GLOBAL_MAX', '2')
    })

    test('limits everyone together', async () => {
      stubServices()
      expect(
        (await call(uploadJson, jsonUpload({}, '203.0.113.1'))).statusCode
      ).toBe(200)
      expect(
        (await call(uploadJson, jsonUpload({}, '203.0.113.2'))).statusCode
      ).toBe(200)
      const limited = await call(uploadJson, jsonUpload({}, '203.0.113.3'))
      expect(limited.statusCode).toBe(429)
      expect(limited.headers['Retry-After']).toBe('600')
    })

    test('refused logins do not use the overall budget', async () => {
      vi.stubEnv('UPLOAD_AUTH', 'pfpk')
      stubServices((token) =>
        token === 'good-token'
          ? new Response(JSON.stringify({ uuid: 'profile-1' }), {
              status: 200,
            })
          : new Response('{}', { status: 401 })
      )
      for (let i = 0; i < 5; i++) {
        expect((await call(uploadJson, jsonUpload())).statusCode).toBe(401)
      }
      const login = { authorization: 'Bearer good-token' }
      expect((await call(uploadJson, jsonUpload(login))).statusCode).toBe(200)
      expect((await call(uploadJson, jsonUpload(login))).statusCode).toBe(200)
      expect((await call(uploadJson, jsonUpload(login))).statusCode).toBe(429)
    })
  })

  describe('invalid settings turn uploads off', () => {
    test.each([
      ['UPLOAD_AUTH', 'jwt'],
      ['UPLOAD_RATE_LIMIT_MAX', '0'],
      ['UPLOAD_RATE_LIMIT_MAX', 'abc'],
      ['UPLOAD_RATE_LIMIT_MAX', '1.5'],
      ['UPLOAD_RATE_LIMIT_GLOBAL_MAX', '-1'],
      ['UPLOAD_RATE_LIMIT_WINDOW_SECONDS', '0'],
      ['UPLOAD_RATE_LIMIT_WINDOW_SECONDS', '86401'],
      ['UPLOAD_RATE_LIMIT_IP_HEADER', 'x forwarded for'],
    ])('%s=%s', async (name, value) => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      const { storageCalls } = stubServices()
      vi.stubEnv(name, value)

      const status = await call(uploadStatus, { method: 'GET' })
      expect(status.body).toEqual({ enabled: false })

      for (const [, handler] of ROUTES) {
        const res = await call(handler, jsonUpload())
        expect(res.statusCode).toBe(503)
        expect((res.body as any).code).toBe('uploads_disabled')
      }
      expect(storageCalls).toHaveLength(0)

      // The log names the variable but never the value.
      expect(consoleError).toHaveBeenCalled()
      for (const [message] of consoleError.mock.calls) {
        expect(message).toContain(name)
        // Values too short to tell apart from the message text are skipped.
        if (value.length >= 3) {
          expect(message).not.toContain(value)
        }
      }
      consoleError.mockRestore()
    })

    test('UPLOAD_AUTH=pfpk with the profile service off', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.stubEnv('UPLOAD_AUTH', 'pfpk')
      env.pfpkEnabled = false
      const status = await call(uploadStatus, { method: 'GET' })
      expect(status.body).toEqual({ enabled: false })
      const res = await call(uploadJson, jsonUpload())
      expect(res.statusCode).toBe(503)
      vi.restoreAllMocks()
    })

    test('UPLOAD_AUTH=pfpk without a site URL', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.stubEnv('UPLOAD_AUTH', 'pfpk')
      env.siteUrl = 'undefined'
      const status = await call(uploadStatus, { method: 'GET' })
      expect(status.body).toEqual({ enabled: false })
      vi.restoreAllMocks()
    })
  })
})

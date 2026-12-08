import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const s3 = vi.hoisted(() => ({
  clientOptions: [] as any[],
  sent: [] as any[],
  // Response headers returned for PutObject.
  putHeaders: { 'x-amz-meta-cid': 'bafyfilebasecid' } as Record<string, string>,
  // Metadata returned for HeadObject.
  headMetadata: {} as Record<string, string>,
}))

vi.mock('@aws-sdk/client-s3', () => {
  class PutObjectCommand {
    input: any
    middlewares: any[] = []
    middlewareStack = {
      add: (middleware: any) => this.middlewares.push(middleware),
    }
    constructor(input: any) {
      this.input = input
    }
  }
  class HeadObjectCommand {
    input: any
    constructor(input: any) {
      this.input = input
    }
  }
  class S3 {
    constructor(options: any) {
      s3.clientOptions.push(options)
    }
    async send(command: any) {
      s3.sent.push(command)
      if (command instanceof PutObjectCommand) {
        // Run the middleware like the SDK does with a response.
        let handler = async () => ({
          response: { statusCode: 200, headers: s3.putHeaders },
          output: {},
        })
        for (const middleware of command.middlewares) {
          const next = handler
          handler = middleware(next)
        }
        await handler()
        return {}
      }
      return { Metadata: s3.headMetadata }
    }
  }
  return { HeadObjectCommand, PutObjectCommand, S3 }
})

import {
  UploadsDisabledError,
  getUploadErrorResponse,
  getUploadStatus,
  resolveUploadProvider,
  uploadToIpfs,
} from '.'

const FILEBASE_ENV = {
  FILEBASE_ACCESS_KEY_ID: 'filebase-key',
  FILEBASE_SECRET_ACCESS_KEY: 'filebase-secret',
  FILEBASE_BUCKET: 'dao-dao-ui',
}

beforeEach(() => {
  s3.clientOptions.length = 0
  s3.sent.length = 0
  s3.putHeaders = { 'x-amz-meta-cid': 'bafyfilebasecid' }
  s3.headMetadata = {}
  vi.mocked(console.error).mockClear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('resolveUploadProvider', () => {
  test('defaults to Filebase when its three values are set', () => {
    expect(resolveUploadProvider(FILEBASE_ENV)?.id).toBe('filebase')
    expect(
      resolveUploadProvider({ ...FILEBASE_ENV, UPLOAD_PROVIDER: '' })?.id
    ).toBe('filebase')
  })

  test('is off when nothing is set or Filebase is incomplete', () => {
    expect(resolveUploadProvider({})).toBeUndefined()
    expect(
      resolveUploadProvider({ ...FILEBASE_ENV, FILEBASE_ACCESS_KEY_ID: '' })
    ).toBeUndefined()
    // The committed env files set only the bucket.
    expect(
      resolveUploadProvider({ FILEBASE_BUCKET: 'dao-dao-ui' })
    ).toBeUndefined()
    expect(console.error).not.toHaveBeenCalled()
  })

  test('is off with none', () => {
    expect(
      resolveUploadProvider({ ...FILEBASE_ENV, UPLOAD_PROVIDER: 'none' })
    ).toBeUndefined()
  })

  test('selects each provider', () => {
    expect(
      resolveUploadProvider({ ...FILEBASE_ENV, UPLOAD_PROVIDER: 'filebase' })
        ?.id
    ).toBe('filebase')
    expect(
      resolveUploadProvider({
        UPLOAD_PROVIDER: 's3',
        UPLOAD_S3_ENDPOINT: 'https://s3.example.org',
        UPLOAD_S3_BUCKET: 'bucket',
        UPLOAD_S3_ACCESS_KEY_ID: 'key',
        UPLOAD_S3_SECRET_ACCESS_KEY: 'secret',
      })?.id
    ).toBe('s3')
    expect(
      resolveUploadProvider({
        UPLOAD_PROVIDER: 'Pinata',
        UPLOAD_PINATA_JWT: 'jwt',
      })?.id
    ).toBe('pinata')
    expect(
      resolveUploadProvider({
        UPLOAD_PROVIDER: 'kubo',
        UPLOAD_KUBO_API_URL: 'http://127.0.0.1:5001',
      })?.id
    ).toBe('kubo')
  })

  test('is off and logs the variable name when a required value is missing', () => {
    expect(
      resolveUploadProvider({
        UPLOAD_PROVIDER: 'pinata',
        // Filebase values do not apply to an explicit provider.
        ...FILEBASE_ENV,
      })
    ).toBeUndefined()
    expect(console.error).toHaveBeenCalledWith(
      'Uploads are off: UPLOAD_PROVIDER=pinata requires UPLOAD_PINATA_JWT.'
    )

    expect(
      resolveUploadProvider({
        UPLOAD_PROVIDER: 's3',
        UPLOAD_S3_ENDPOINT: 'https://s3.example.org',
        UPLOAD_S3_SECRET_ACCESS_KEY: 'super-secret',
      })
    ).toBeUndefined()
    const message = vi.mocked(console.error).mock.calls.at(-1)?.[0]
    expect(message).toContain('UPLOAD_S3_BUCKET, UPLOAD_S3_ACCESS_KEY_ID')
    expect(message).not.toContain('super-secret')
  })

  test('is off and logs an error for an unknown provider', () => {
    expect(
      resolveUploadProvider({ ...FILEBASE_ENV, UPLOAD_PROVIDER: 'dropbox' })
    ).toBeUndefined()
    expect(console.error).toHaveBeenCalledWith(
      'Uploads are off: UPLOAD_PROVIDER must be one of filebase, s3, pinata, kubo or none.'
    )
  })

  test('getUploadStatus reflects the configuration', () => {
    expect(getUploadStatus(FILEBASE_ENV)).toEqual({ enabled: true })
    expect(getUploadStatus({})).toEqual({ enabled: false })
  })
})

describe('S3-compatible providers', () => {
  test('Filebase uses exactly the previous client options and request', async () => {
    const provider = resolveUploadProvider(FILEBASE_ENV)!
    const data = Buffer.from('image bytes')

    await expect(
      provider.upload({ data, path: 'abc.png', contentType: 'image/png' })
    ).resolves.toBe('bafyfilebasecid')

    expect(s3.clientOptions).toEqual([
      {
        credentials: {
          accessKeyId: 'filebase-key',
          secretAccessKey: 'filebase-secret',
        },
        endpoint: 'https://s3.filebase.com',
        region: 'us-east-1',
        forcePathStyle: true,
      },
    ])
    expect(s3.sent).toHaveLength(1)
    expect(s3.sent[0].input).toEqual({
      Bucket: 'dao-dao-ui',
      Key: 'abc.png',
      ContentType: 'image/png',
      Body: data,
      ACL: 'public-read',
    })
  })

  test('Filebase rejects when no CID is returned', async () => {
    s3.putHeaders = {}
    await expect(
      resolveUploadProvider(FILEBASE_ENV)!.upload({ data: 'x', path: 'a.json' })
    ).rejects.toThrow('No CID found.')
  })

  test('a generic S3 service uses its settings and falls back to HeadObject', async () => {
    s3.putHeaders = {}
    s3.headMetadata = { 'ipfs-hash': 'bafyheadcid' }

    const provider = resolveUploadProvider({
      UPLOAD_PROVIDER: 's3',
      UPLOAD_S3_ENDPOINT: 'https://endpoint.4everland.co/',
      UPLOAD_S3_REGION: 'eu-west-2',
      UPLOAD_S3_BUCKET: 'my-bucket',
      UPLOAD_S3_ACCESS_KEY_ID: 'key',
      UPLOAD_S3_SECRET_ACCESS_KEY: 'secret',
      UPLOAD_S3_CID_METADATA_KEY: 'ipfs-hash',
    })!

    await expect(
      provider.upload({
        data: '{}',
        path: 'a.json',
        contentType: 'application/json',
      })
    ).resolves.toBe('bafyheadcid')

    expect(s3.clientOptions[0]).toEqual({
      credentials: { accessKeyId: 'key', secretAccessKey: 'secret' },
      endpoint: 'https://endpoint.4everland.co',
      region: 'eu-west-2',
      forcePathStyle: true,
    })
    expect(s3.sent.map((c) => c.constructor.name)).toEqual([
      'PutObjectCommand',
      'HeadObjectCommand',
    ])
    expect(s3.sent[1].input).toEqual({ Bucket: 'my-bucket', Key: 'a.json' })
  })

  test('a generic S3 service reads the CID header for its metadata key', async () => {
    s3.putHeaders = { 'x-amz-meta-ipfs-hash': 'bafyheadercid' }
    const provider = resolveUploadProvider({
      UPLOAD_PROVIDER: 's3',
      UPLOAD_S3_ENDPOINT: 'https://s3.example.org',
      UPLOAD_S3_BUCKET: 'b',
      UPLOAD_S3_ACCESS_KEY_ID: 'k',
      UPLOAD_S3_SECRET_ACCESS_KEY: 's',
      UPLOAD_S3_CID_METADATA_KEY: 'ipfs-hash',
    })!
    await expect(provider.upload({ data: 'x', path: 'a' })).resolves.toBe(
      'bafyheadercid'
    )
    expect(s3.sent).toHaveLength(1)
  })
})

describe('HTTP providers', () => {
  const mockFetch = (status: number, body: unknown) => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify(body), { status })
    )
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  test('Pinata sends the file, network and name, and resolves the CID', async () => {
    const fetchMock = mockFetch(200, { data: { cid: 'bafypinatacid' } })
    const provider = resolveUploadProvider({
      UPLOAD_PROVIDER: 'pinata',
      UPLOAD_PINATA_JWT: 'secret-jwt',
    })!

    await expect(
      provider.upload({
        data: Buffer.from('png'),
        path: 'folder/image.png',
        contentType: 'image/png',
      })
    ).resolves.toBe('bafypinatacid')

    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://uploads.pinata.cloud/v3/files')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({ Authorization: 'Bearer secret-jwt' })
    const form = init?.body as FormData
    expect(form.get('network')).toBe('public')
    expect(form.get('name')).toBe('folder/image.png')
    const file = form.get('file') as File
    expect(file.name).toBe('image.png')
    expect(file.type).toBe('image/png')
    expect(await file.text()).toBe('png')
  })

  test('Pinata throws on a failed response without leaking the token', async () => {
    mockFetch(401, { error: 'bad jwt secret-jwt' })
    const provider = resolveUploadProvider({
      UPLOAD_PROVIDER: 'pinata',
      UPLOAD_PINATA_JWT: 'secret-jwt',
    })!
    const error = await provider
      .upload({ data: 'x', path: 'a.json' })
      .catch((err) => err)
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('Pinata upload failed with status 401.')
    expect(error.message).not.toContain('secret-jwt')
  })

  test('Pinata throws when no CID is returned', async () => {
    mockFetch(200, { data: {} })
    await expect(
      resolveUploadProvider({
        UPLOAD_PROVIDER: 'pinata',
        UPLOAD_PINATA_JWT: 'jwt',
      })!.upload({ data: 'x', path: 'a.json' })
    ).rejects.toThrow('No CID found.')
  })

  test('Kubo adds and pins the file and resolves the CID', async () => {
    const fetchMock = mockFetch(200, { Name: 'a.json', Hash: 'bafykubocid' })
    const provider = resolveUploadProvider({
      UPLOAD_PROVIDER: 'kubo',
      UPLOAD_KUBO_API_URL: 'http://127.0.0.1:5001/',
      UPLOAD_KUBO_AUTHORIZATION: 'Basic abc',
    })!

    await expect(
      provider.upload({
        data: '{"a":1}',
        path: 'a.json',
        contentType: 'application/json',
      })
    ).resolves.toBe('bafykubocid')

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://127.0.0.1:5001/api/v0/add?pin=true&cid-version=1')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({ Authorization: 'Basic abc' })
    const file = (init?.body as FormData).get('file') as File
    expect(file.name).toBe('a.json')
    expect(await file.text()).toBe('{"a":1}')
  })

  test('Kubo sends no authorization header when none is set', async () => {
    const fetchMock = mockFetch(200, { Hash: 'bafykubocid' })
    await resolveUploadProvider({
      UPLOAD_PROVIDER: 'kubo',
      UPLOAD_KUBO_API_URL: 'http://ipfs:5001',
    })!.upload({ data: 'x', path: 'a' })
    expect(fetchMock.mock.calls[0][1]?.headers).toBeUndefined()
  })

  test('Kubo throws on a failed response without leaking the header', async () => {
    mockFetch(500, { Message: 'boom' })
    const error = await resolveUploadProvider({
      UPLOAD_PROVIDER: 'kubo',
      UPLOAD_KUBO_API_URL: 'http://ipfs:5001',
      UPLOAD_KUBO_AUTHORIZATION: 'Basic secret',
    })!
      .upload({ data: 'x', path: 'a' })
      .catch((err) => err)
    expect(error.message).toBe('Kubo upload failed with status 500.')
  })
})

describe('uploadToIpfs and errors', () => {
  test('throws UploadsDisabledError when no storage is configured', async () => {
    vi.stubEnv('FILEBASE_ACCESS_KEY_ID', '')
    vi.stubEnv('UPLOAD_PROVIDER', '')
    await expect(uploadToIpfs('x', 'a.json')).rejects.toBeInstanceOf(
      UploadsDisabledError
    )
    vi.unstubAllEnvs()
  })

  test('maps errors to responses', () => {
    expect(getUploadErrorResponse(new UploadsDisabledError())).toEqual({
      status: 503,
      body: {
        error: 'File uploads are not configured on this deployment.',
        code: 'uploads_disabled',
      },
    })
    expect(getUploadErrorResponse(new Error('No CID found.'))).toEqual({
      status: 400,
      body: { error: 'No CID found.' },
    })
  })
})

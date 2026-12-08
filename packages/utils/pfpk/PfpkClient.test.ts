import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { TokenJson } from '@dao-dao/types/pfpk'

import { PfpkClient } from './PfpkClient'

vi.mock('../constants/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../constants/env')>()),
  PFPK_API_BASE: 'https://pfpk.example.com',
  PFPK_API_HOSTNAME: 'pfpk.example.com',
}))

vi.mock('../chain', () => ({
  getChainForChainId: (chainId: string) => ({ chainId }),
  getNativeTokenForChainId: () => ({ denomOrAddress: 'ujuno' }),
  getPublicKeyTypeForChain: () => '/cosmos.crypto.secp256k1.PubKey',
}))

const PUBLIC_KEY = new Uint8Array([1, 2, 3])
const STORAGE_KEY = 'pfpkTokens:010203'
const AUDIENCE = 'dao.example.com'

const makeToken = (
  token: string,
  audience: string,
  role: string | null = null
): TokenJson => ({
  id: `${token}-id`,
  token,
  name: null,
  audience: [audience],
  role,
  issuedAt: Math.floor(Date.now() / 1000),
  expiresAt: Math.floor(Date.now() / 1000) + 14 * 24 * 60 * 60,
})

let storage: Map<string, string>
let signAmino: ReturnType<typeof vi.fn>
let fetchMock: ReturnType<typeof vi.fn>

const makeClient = () =>
  new PfpkClient({
    defaultChainId: 'juno-1',
    getOfflineSignerAmino: () => ({
      getAccounts: async () => [
        { address: 'juno1abc', pubkey: PUBLIC_KEY, algo: 'secp256k1' },
      ],
      signAmino,
    }),
  })

beforeEach(() => {
  storage = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  })

  signAmino = vi.fn(async () => {
    throw new Error('signAmino must not be called')
  })

  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://pfpk.example.com/auth')) {
      return new Response(JSON.stringify({ uuid: 'profile-1' }))
    }
    if (url === 'https://pfpk.example.com/tokens' && init?.method === 'POST') {
      const { data } = JSON.parse(init.body as string)
      return new Response(
        JSON.stringify({
          tokens: data.tokens.map((token: { audience: string[] }) =>
            makeToken('created-token', token.audience[0])
          ),
        })
      )
    }
    return new Response('{}', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('findOrCreateTokenSilently', () => {
  test('returns a stored valid token', async () => {
    storage.set(
      STORAGE_KEY,
      JSON.stringify([makeToken('upload-token', AUDIENCE)])
    )
    await expect(
      makeClient().findOrCreateTokenSilently({ audience: AUDIENCE })
    ).resolves.toBe('upload-token')
    expect(signAmino).not.toHaveBeenCalled()
  })

  test('creates a token through a stored admin token', async () => {
    storage.set(
      STORAGE_KEY,
      JSON.stringify([makeToken('admin-token', 'pfpk.example.com', 'admin')])
    )
    await expect(
      makeClient().findOrCreateTokenSilently({ audience: AUDIENCE })
    ).resolves.toBe('created-token')
    expect(signAmino).not.toHaveBeenCalled()

    const [, init] = fetchMock.mock.calls.find(
      ([url]) => url === 'https://pfpk.example.com/tokens'
    )!
    expect(new Headers(init.headers).get('Authorization')).toBe(
      'Bearer admin-token'
    )
    expect(JSON.parse(init.body).data.tokens).toEqual([
      { audience: [AUDIENCE] },
    ])
    // The new token is saved for the next upload.
    expect(storage.get(STORAGE_KEY)).toContain('created-token')
  })

  test('resolves null with no admin token', async () => {
    await expect(
      makeClient().findOrCreateTokenSilently({ audience: AUDIENCE })
    ).resolves.toBeNull()
    expect(signAmino).not.toHaveBeenCalled()
    expect(
      fetchMock.mock.calls.some(
        ([url]) => url === 'https://pfpk.example.com/tokens'
      )
    ).toBe(false)
  })

  test('resolves null for a profile service token that does not exist', async () => {
    await expect(
      makeClient().findOrCreateTokenSilently({
        audience: 'pfpk.example.com',
        role: 'admin',
      })
    ).resolves.toBeNull()
    expect(signAmino).not.toHaveBeenCalled()
  })
})

import { CometClient } from '@cosmjs/tendermint-rpc'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { ChainId } from '@dao-dao/types'

import { EndpointPool } from '../rpc/EndpointPool'
import { SecretCosmWasmClient } from './client'
import { SecretClientOptions } from './restFailover'
import { SecretSigningCosmWasmClient } from './signingClient'

// These tests run the real secretjs with the global fetch stubbed. secretjs
// looks up the global fetch at call time (and replaces it with cross-fetch when
// it is imported under Node), so the stub is installed after the import.

const A = 'https://a.test'
const B = 'https://b.test'
const ADDRESS = 'secret1x'
// secret-4 has a built-in query encryption key, so no key request is made.
const CHAIN_ID = ChainId.SecretMainnet

// The shape a Secret Network REST endpoint returns for
// /compute/v1beta1/contracts/<code ID>.
const contractsByCodeId = {
  contract_infos: [
    {
      contract_address: ADDRESS,
      contract_info: { code_id: '1', creator: 'secret1creator', label: 'l' },
    },
  ],
}

type Responder = (url: string) => Response | Promise<Response>

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
const text = (status: number, body: string) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html' } })

let requests: string[] = []
const stubFetch = (respond: Responder) => {
  requests = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input)
    requests.push(url)
    return respond(url)
  })
}

const pool = () =>
  new EndpointPool([A, B], {
    baseBackoffMs: 10,
    maxBackoffMs: 20,
  })

const makeClient = (options: Partial<SecretClientOptions> = {}) =>
  SecretCosmWasmClient.secretCreate(undefined as unknown as CometClient, {
    chainId: CHAIN_ID,
    url: A,
    restEndpoints: pool(),
    ...options,
  })

const outcome = <T>(promise: Promise<T>) =>
  promise.then(
    (value) => ({ value }),
    (error) => ({ error })
  )

const contractsPath = '/compute/v1beta1/contracts/1'

describe('Secret Network clients fail over between REST endpoints', () => {
  beforeEach(() => {
    requests = []
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test.each([
    ['429 with an HTML body', () => text(429, '<html><body>429</body></html>')],
    [
      '429 with a JSON body',
      () => json(429, { message: 'API rate limit exceeded' }),
    ],
    ['502 with a text body', () => text(502, 'error code: 502')],
    [
      'a network failure',
      () => {
        throw new TypeError('Failed to fetch')
      },
    ],
  ])('getContracts: %s on A is answered by B', async (_, failure) => {
    stubFetch((url) =>
      url.startsWith(A) ? failure() : json(200, contractsByCodeId)
    )
    const client = await makeClient()

    expect(await client.getContracts(1)).toEqual([ADDRESS])
    expect(requests.map((url) => url.replace(/\?.*$/, ''))).toEqual([
      A + contractsPath,
      B + contractsPath,
    ])
  })

  test('a gateway error from A is the chain answering: rejected unchanged, B gets no request', async () => {
    const body = { code: 5, message: 'not found', details: [] }
    stubFetch((url) => (url.startsWith(A) ? json(404, body) : json(200, {})))
    const client = await makeClient()

    expect(await outcome(client.getContracts(1))).toEqual({
      error: body,
    })
    expect(requests.every((url) => url.startsWith(A))).toBe(true)
    expect(requests).toHaveLength(1)
  })

  test('queryContractSmart runs again on B when A rate-limits the code hash lookup, and B’s chain error is returned', async () => {
    const chainError = { code: 2, message: 'some chain error', details: [] }
    stubFetch((url) => {
      if (url.startsWith(A)) {
        return text(429, '<html>429</html>')
      }
      return url.includes('/code_hash/')
        ? json(200, { code_hash: 'ab'.repeat(32) })
        : json(400, chainError)
    })
    const client = await makeClient()

    expect(
      await outcome(client.queryContractSmart(ADDRESS, { config: {} }))
    ).toEqual({ error: chainError })
    expect(requests.filter((url) => url.startsWith(A))).toHaveLength(1)
    expect(
      requests
        .filter((url) => url.startsWith(B))
        .map((url) => url.replace(B, '').replace(/\?.*$/, ''))
    ).toEqual([
      `/compute/v1beta1/code_hash/by_contract_address/${ADDRESS}`,
      `/compute/v1beta1/query/${ADDRESS}`,
    ])
  })

  test('without restEndpoints only url is used, five times for a persistent 429', async () => {
    stubFetch(() => text(429, '<html>429</html>'))
    const client = await makeClient({
      restEndpoints: undefined,
    })

    // Fake timers skip the default cool-downs (several seconds in all).
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const result = outcome(client.getContracts(1))
      await vi.runAllTimersAsync()
      const { error } = (await result) as { error: unknown }
      expect(error).toBeInstanceOf(SyntaxError)
    } finally {
      vi.useRealTimers()
    }
    expect(requests).toHaveLength(5)
    expect(requests.every((url) => url.startsWith(A + contractsPath))).toBe(
      true
    )
  })

  test('the signing client fails over read queries', async () => {
    stubFetch((url) =>
      url.startsWith(A)
        ? text(429, '<html>429</html>')
        : json(200, contractsByCodeId)
    )
    const client = await makeSigningClient()

    expect(await client.getContracts(1)).toEqual([ADDRESS])
    expect(requests.map((url) => url.replace(/\?.*$/, ''))).toEqual([
      A + contractsPath,
      B + contractsPath,
    ])
  })

  test('transactions stay on the first endpoint and are never sent to B', async () => {
    stubFetch((url) =>
      url.startsWith(A)
        ? text(429, '<html>429</html>')
        : json(200, contractsByCodeId)
    )
    const client = await makeSigningClient()
    expect(
      (client.forceGetSecretNetworkClient() as unknown as { url: string }).url
    ).toBe(A)

    const result = await outcome(
      client.executeMultiple(
        ADDRESS,
        [{ contractAddress: ADDRESS, msg: { do: {} } }],
        100_000
      )
    )
    expect(result).toHaveProperty('error')
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every((url) => url.startsWith(A))).toBe(true)
  })
})

const makeSigningClient = () => {
  const signer = {
    getAccounts: async () => [
      {
        address: ADDRESS,
        algo: 'secp256k1' as const,
        pubkey: new Uint8Array(33),
      },
    ],
    signAmino: vi.fn(async () => {
      throw new Error('signing is not expected in this test')
    }),
  }
  return SecretSigningCosmWasmClient.secretCreateWithSigner(
    undefined as unknown as CometClient,
    signer,
    {},
    {
      chainId: CHAIN_ID,
      url: A,
      wallet: signer,
      walletAddress: ADDRESS,
      restEndpoints: pool(),
    }
  )
}

import { toBase64 } from '@cosmjs/encoding'
import type { OfflineSigner } from '@cosmjs/proto-signing'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { QueryBalanceResponse } from '@dao-dao/types/protobuf/codegen/cosmos/bank/v1beta1/query'

import {
  ChainClientRouter,
  cosmosProtoRpcClientRouter,
  getCometClientForChainId,
  getRestEndpointPoolForChainId,
  getSecretSigningCosmWasmClientForChainId,
  getSigningCosmWasmClientForChainId,
  getSigningStargateClientForChainId,
  ibcProtoRpcClientRouter,
} from './client'

/**
 * RPC endpoints of the made-up chains used by the protobuf router tests. Each
 * test uses its own chain because Comet clients are cached per chain.
 */
const testRpcs: Record<string, string[]> = {
  'failover-1': ['https://a.test', 'https://b.test'],
  'retry-1': ['https://a.test'],
  'shared-1': ['https://a.test'],
}

/**
 * Add a made-up chain with endpoints A and B, so a test starts with a new
 * Comet client and no cool-downs.
 */
let signingChainCount = 0
const newChain = () => {
  const chainId = `signing-${signingChainCount++}`
  testRpcs[chainId] = ['https://a.test', 'https://b.test']
  return chainId
}

/**
 * REST endpoints of the made-up chains used by the REST endpoint pool tests.
 */
const testLcds: Record<string, string[]> = {
  'rest-1': ['https://rest-a.test', 'https://rest-b.test'],
  'rest-2': ['https://rest-c.test'],
}

vi.mock('./chain', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./chain')>()),
  getLcdsForChainId: (chainId: string) =>
    testLcds[chainId] ?? ['https://rest.test'],
  getRpcForChainId: (chainId: string, offset = 0) =>
    testRpcs[chainId][offset % testRpcs[chainId].length],
  getRpcsForChainId: (chainId: string) => testRpcs[chainId],
}))

test('each chain has one REST endpoint pool built from its REST endpoints', () => {
  const pool = getRestEndpointPoolForChainId('rest-1')
  expect(pool.urls).toEqual(testLcds['rest-1'])
  expect(getRestEndpointPoolForChainId('rest-1')).toBe(pool)

  const other = getRestEndpointPoolForChainId('rest-2')
  expect(other).not.toBe(pool)
  expect(other.urls).toEqual(testLcds['rest-2'])
})

test('concurrent connects to a chain share one connection', async () => {
  let resolveConnect: (client: { chainId: string }) => void = () => {}
  const handleConnect = vi.fn(
    () =>
      new Promise<{ chainId: string }>((resolve) => {
        resolveConnect = resolve
      })
  )
  const router = new ChainClientRouter({ handleConnect })

  const connects = Array.from({ length: 30 }, () => router.connect('juno-1'))
  expect(handleConnect).toHaveBeenCalledTimes(1)

  const client = { chainId: 'juno-1' }
  resolveConnect(client)
  const clients = await Promise.all(connects)
  expect(clients.every((c) => c === client)).toBe(true)

  // Later calls reuse the connected client.
  expect(await router.connect('juno-1')).toBe(client)
  expect(handleConnect).toHaveBeenCalledTimes(1)
})

test('each chain gets its own connection', async () => {
  const handleConnect = vi.fn(async (chainId: string) => ({ chainId }))
  const router = new ChainClientRouter({ handleConnect })

  const [juno, osmosis] = await Promise.all([
    router.connect('juno-1'),
    router.connect('osmosis-1'),
  ])
  expect(juno.chainId).toBe('juno-1')
  expect(osmosis.chainId).toBe('osmosis-1')
  expect(handleConnect).toHaveBeenCalledTimes(2)
})

test('a failed connect is not cached and the next call connects again', async () => {
  const handleConnect = vi
    .fn<(chainId: string) => Promise<{ chainId: string }>>()
    .mockRejectedValueOnce(new Error('Bad status on response: 429'))
    .mockImplementation(async (chainId) => ({ chainId }))
  const router = new ChainClientRouter({ handleConnect })

  const failed = await Promise.allSettled([
    router.connect('juno-1'),
    router.connect('juno-1'),
  ])
  expect(failed.map(({ status }) => status)).toEqual(['rejected', 'rejected'])
  expect(handleConnect).toHaveBeenCalledTimes(1)

  expect(await router.connect('juno-1')).toEqual({ chainId: 'juno-1' })
  expect(handleConnect).toHaveBeenCalledTimes(2)
})

describe('RPC clients over the shared transport', () => {
  type JsonRpcRequest = {
    jsonrpc: '2.0'
    id: number
    method: string
    params: Record<string, unknown>
  }
  type Call = { url: string; at: number; requests: JsonRpcRequest[] }

  const status = {
    node_info: {
      protocol_version: { p2p: '8', block: '11', app: '0' },
      id: 'aa'.repeat(20),
      listen_addr: 'tcp://0.0.0.0:26656',
      network: 'test-1',
      version: '0.38.12',
      channels: '40',
      moniker: 'test',
      other: { tx_index: 'on', rpc_address: 'tcp://0.0.0.0:26657' },
    },
    sync_info: {
      latest_block_hash: 'bb'.repeat(32),
      latest_app_hash: 'cc'.repeat(32),
      latest_block_height: '100',
      latest_block_time: '2026-12-01T00:00:00.000000000Z',
      catching_up: false,
    },
    validator_info: {
      address: 'dd'.repeat(20),
      pub_key: {
        type: 'tendermint/PubKeyEd25519',
        value: toBase64(new Uint8Array(32)),
      },
      voting_power: '0',
    },
  }

  const balanceResult = (amount: string) => ({
    response: {
      code: 0,
      log: '',
      info: '',
      index: '0',
      key: null,
      value: toBase64(
        QueryBalanceResponse.encode({
          balance: { denom: 'ujuno', amount },
        }).finish()
      ),
      proofOps: null,
      height: '100',
      codespace: '',
    },
  })

  /**
   * Stub the global fetch, which the shared transport uses. `respond` gets each
   * HTTP request and returns either an HTTP status to fail with or a
   * function giving the result of each JSON-RPC call.
   */
  const stubFetch = (
    respond: (
      call: Call,
      index: number
    ) =>
      | Response
      | { status: number; headers?: Record<string, string> }
      | ((request: JsonRpcRequest) => unknown)
  ) => {
    const calls: Call[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
        // An unbatched client sends a single object instead of an array.
        const body = JSON.parse(init.body as string)
        const call = {
          url,
          at: Date.now(),
          requests: (Array.isArray(body) ? body : [body]) as JsonRpcRequest[],
        }
        calls.push(call)
        const answer = respond(call, calls.length - 1)
        if (answer instanceof Response) {
          return answer
        }
        if (typeof answer !== 'function') {
          return new Response('', answer)
        }
        const results = call.requests.map((request) => ({
          jsonrpc: '2.0',
          id: request.id,
          result: answer(request),
        }))
        return new Response(
          JSON.stringify(Array.isArray(body) ? results : results[0]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      })
    )
    return calls
  }

  const answerQueries =
    (amount = '42') =>
    (request: JsonRpcRequest) =>
      request.method === 'status' ? status : balanceResult(amount)

  const methods = (call: Call) => call.requests.map(({ method }) => method)

  /**
   * Advance fake time until the promise settles. Real macrotasks run between
   * steps so the lazily imported query modules can load.
   */
  const run = async <T>(promise: Promise<T>): Promise<T> => {
    let done = false
    promise.then(
      () => (done = true),
      () => (done = true)
    )
    for (let i = 0; i < 2000 && !done; i++) {
      await vi.advanceTimersByTimeAsync(10)
      await new Promise((resolve) => setImmediate(resolve))
    }
    return promise
  }

  const queryBalance = async (chainId: string) => {
    const client = await cosmosProtoRpcClientRouter.connect(chainId)
    return await client.bank.v1beta1.balance({
      address: 'juno1test',
      denom: 'ujuno',
    })
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
    // No backoff jitter.
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test('a query rate-limited by one endpoint fails over to the next', async () => {
    const calls = stubFetch(({ url, requests }) =>
      url === 'https://a.test' &&
      requests.some(({ method }) => method === 'abci_query')
        ? { status: 429 }
        : answerQueries()
    )

    const response = await run(queryBalance('failover-1'))

    expect(response.balance).toEqual({ denom: 'ujuno', amount: '42' })
    expect(calls.map((call) => [call.url, methods(call)])).toEqual([
      ['https://a.test', ['status']],
      ['https://a.test', ['abci_query']],
      ['https://b.test', ['abci_query']],
    ])
  })

  test('a query rate-limited by the only endpoint is retried after Retry-After', async () => {
    const calls = stubFetch((_, index) =>
      index === 1
        ? { status: 429, headers: { 'Retry-After': '2' } }
        : answerQueries('7')
    )

    const response = await run(queryBalance('retry-1'))

    expect(response.balance).toEqual({ denom: 'ujuno', amount: '7' })
    expect(calls.map(methods)).toEqual([
      ['status'],
      ['abci_query'],
      ['abci_query'],
    ])
    expect(calls[2].at - calls[1].at).toBeGreaterThanOrEqual(2000)
  })

  test('routers for one chain share its transport, so their queries are batched together', async () => {
    const calls = stubFetch(() => answerQueries())

    const [cosmos, ibc] = await run(
      Promise.all([
        cosmosProtoRpcClientRouter.connect('shared-1'),
        ibcProtoRpcClientRouter.connect('shared-1'),
      ])
    )
    // One version probe for both routers.
    expect(calls.map(methods)).toEqual([['status']])

    const [balance] = await run(
      Promise.all([
        cosmos.bank.v1beta1.balance({ address: 'juno1test', denom: 'ujuno' }),
        ibc.applications.transfer.v1
          .denomTrace({ hash: 'ABC' })
          .catch(() => undefined),
      ])
    )

    expect(balance.balance).toEqual({ denom: 'ujuno', amount: '42' })
    expect(calls.map(methods)).toEqual([
      ['status'],
      ['abci_query', 'abci_query'],
    ])
  })
  describe('signing clients', () => {
    // A signer is only needed to sign, which these tests do not do.
    const signer = {} as OfflineSigner
    const txBytes = new Uint8Array([1, 2, 3])
    const HASH_A = 'AA'.repeat(32)
    const HASH_B = 'BB'.repeat(32)

    const broadcastResult = (hash: string) => ({
      code: 0,
      data: '',
      log: '',
      codespace: '',
      hash,
    })

    const txSearchResult = (hash?: string) =>
      hash
        ? {
            txs: [
              {
                hash,
                height: '101',
                index: 0,
                tx: toBase64(txBytes),
                tx_result: {
                  code: 0,
                  data: '',
                  log: '',
                  events: [],
                  gas_wanted: '100',
                  gas_used: '90',
                },
              },
            ],
            total_count: '1',
          }
        : { txs: [], total_count: '0' }

    const isBroadcast = (call: Call) =>
      call.requests.some(({ method }) => method.startsWith('broadcast_tx'))

    /**
     * Broadcast requests sent to each endpoint.
     */
    const broadcastsPerUrl = (calls: Call[]) =>
      calls
        .filter(isBroadcast)
        .reduce(
          (counts, { url }) => ({ ...counts, [url]: (counts[url] ?? 0) + 1 }),
          {} as Record<string, number>
        )

    /**
     * Answer every call, with each endpoint's hash for broadcasts and the
     * transaction for searches.
     */
    const answerAll =
      (hash: string, found = true) =>
      (request: JsonRpcRequest) =>
        request.method === 'status'
          ? status
          : request.method.startsWith('broadcast_tx')
            ? broadcastResult(hash)
            : request.method === 'tx_search'
              ? txSearchResult(found ? hash : undefined)
              : balanceResult('1')

    const broadcast = async (chainId: string) => {
      const client = await getSigningStargateClientForChainId(chainId, signer)
      return await client.broadcastTx(txBytes, 10_000, 100)
    }

    test('signing clients share the chain transport with read queries', async () => {
      const calls = stubFetch(() => answerQueries())

      const chainId = newChain()
      const cometClient = await run(getCometClientForChainId(chainId))
      const [cosmWasm, stargate, secret] = await run(
        Promise.all([
          getSigningCosmWasmClientForChainId(chainId, signer),
          getSigningStargateClientForChainId(chainId, signer),
          getSecretSigningCosmWasmClientForChainId(
            chainId,
            signer,
            {},
            {
              url: 'https://rest.test',
              chainId,
            }
          ),
        ])
      )

      // One version probe for the chain, however many clients are made.
      expect(calls.map(methods)).toEqual([['status']])
      for (const client of [cosmWasm, stargate, secret]) {
        expect(
          (
            client as unknown as { forceGetCometClient: () => unknown }
          ).forceGetCometClient()
        ).toBe(cometClient)
      }
    })

    test('a query before the broadcast fails over to the next endpoint', async () => {
      const calls = stubFetch(({ url, requests }) =>
        url === 'https://a.test' &&
        requests.some(({ method }) => method === 'abci_query')
          ? { status: 503 }
          : answerQueries('5')
      )

      const client = await run(
        getSigningStargateClientForChainId(newChain(), signer)
      )
      const balance = await run(client.getBalance('juno1test', 'ujuno'))

      expect(balance).toEqual({ denom: 'ujuno', amount: '5' })
      expect(calls.map((call) => [call.url, methods(call)])).toEqual([
        ['https://a.test', ['status']],
        ['https://a.test', ['abci_query']],
        ['https://b.test', ['abci_query']],
      ])
    })

    test.each([
      ['502', () => ({ status: 502 }), 'Bad status on response: 502'],
      ['503', () => ({ status: 503 }), 'Bad status on response: 503'],
      ['504', () => ({ status: 504 }), 'Bad status on response: 504'],
      [
        'a body that is not JSON',
        () => new Response('<html>Too busy</html>', { status: 200 }),
        'RPC response was not valid JSON',
      ],
      [
        'a network error',
        () => {
          throw new TypeError('Failed to fetch')
        },
        'Failed to fetch',
      ],
    ] as const)(
      'a broadcast answered with %s is rejected and sent nowhere else',
      async (_name, fail, message) => {
        const calls = stubFetch((call) =>
          call.url === 'https://a.test' && isBroadcast(call)
            ? fail()
            : answerAll(call.url === 'https://a.test' ? HASH_A : HASH_B)
        )

        await expect(run(broadcast(newChain()))).rejects.toThrow(message)

        expect(broadcastsPerUrl(calls)).toEqual({ 'https://a.test': 1 })
        // Nothing is polled for a broadcast that failed.
        expect(calls.flatMap(methods)).not.toContain('tx_search')
      }
    )

    test('a broadcast rate-limited by one endpoint is sent once to the next', async () => {
      const calls = stubFetch((call) =>
        call.url === 'https://a.test' && isBroadcast(call)
          ? { status: 429 }
          : answerAll(call.url === 'https://a.test' ? HASH_A : HASH_B)
      )

      const result = await run(broadcast(newChain()))

      expect(result.transactionHash).toBe(HASH_B)
      expect(result.code).toBe(0)
      expect(broadcastsPerUrl(calls)).toEqual({
        'https://a.test': 1,
        'https://b.test': 1,
      })
    })

    test('confirmation polling fails over after a successful broadcast', async () => {
      const calls = stubFetch(({ url, requests }) =>
        url === 'https://a.test' &&
        requests.some(({ method }) => method === 'tx_search')
          ? { status: 503 }
          : answerAll(HASH_A)
      )

      const result = await run(broadcast(newChain()))

      expect(result.transactionHash).toBe(HASH_A)
      expect(result.height).toBe(101)
      expect(broadcastsPerUrl(calls)).toEqual({ 'https://a.test': 1 })
      expect(
        calls
          .filter((call) => methods(call).includes('tx_search'))
          .map(({ url }) => url)
      ).toEqual(['https://a.test', 'https://b.test'])
    })

    test('a broadcast that is never found times out without another broadcast', async () => {
      const calls = stubFetch(() => answerAll(HASH_A, false))

      await expect(run(broadcast(newChain()))).rejects.toThrow(
        `Transaction with ID ${HASH_A} was submitted but was not yet found on the chain.`
      )

      expect(broadcastsPerUrl(calls)).toEqual({ 'https://a.test': 1 })
      expect(
        calls.filter((call) => methods(call).includes('tx_search')).length
      ).toBeGreaterThan(1)
    })
  })
})

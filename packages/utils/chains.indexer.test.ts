import { afterEach, describe, expect, test, vi } from 'vitest'

import { ChainId, SupportedChainIndexerMode } from '@dao-dao/types'

// Loading the chain list fresh for each test is slow.
vi.setConfig({ testTimeout: 60_000 })

const HUB = ChainId.CosmosHubMainnet
const TERRA = ChainId.TerraMainnet
const OPERATOR_URL = 'https://indexer.example.org'

const hubIndexer = (mode = 'tx', url = OPERATOR_URL) =>
  JSON.stringify({ [HUB]: { mode, url } })

// Supported chains are empty when NODE_ENV is 'test' (see TEST_ENV), so load
// the chain helpers with a non-test environment to assert on the real config.
const load = async (env: Record<string, string> = {}) => {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('NEXT_PUBLIC_MAINNET', 'true')
  vi.stubEnv('NEXT_PUBLIC_SUPPORTED_CHAIN_IDS', '')
  vi.stubEnv('NEXT_PUBLIC_INDEXER_URL', '')
  vi.stubEnv('NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS', '')
  vi.stubEnv('NEXT_PUBLIC_CHAIN_INDEXERS', '')
  vi.stubEnv('NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST', '')
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value)
  }
  const chain = await import('./chain')
  const constants = await import('./constants')
  const modeOf = (chainId: string) =>
    constants.SUPPORTED_CHAINS.find((c) => c.chainId === chainId)?.indexer
  return { ...chain, ...constants, modeOf }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('with no operator indexer (default)', () => {
  test('built-in modes, URLs and websocket are unchanged', async () => {
    const c = await load()

    expect(c.CHAIN_INDEXER_OVERRIDES).toEqual({})
    expect(c.modeOf(HUB)).toBe(SupportedChainIndexerMode.None)
    expect(c.modeOf(TERRA)).toBe(SupportedChainIndexerMode.Tx)
    expect(c.chainIsIndexed(HUB, SupportedChainIndexerMode.Tx)).toBe(false)

    expect(c.getIndexerUrlForChainId(TERRA)).toBe(
      'https://indexer.daodao.zone/phoenix-1'
    )
    // A chain without an indexer still has DAO DAO's URL, which the home page
    // counts use.
    expect(c.getIndexerUrlForChainId(HUB)).toBe(
      'https://indexer.daodao.zone/cosmoshub-4'
    )

    expect(c.WEB_SOCKET_PUSHER_HOST).toBe('ws.indexer.zone')
    expect(c.WEB_SOCKET_PUSHER_HOST_IS_CUSTOM).toBe(false)
    expect(c.chainHasWebSocket(TERRA)).toBe(true)
    expect(c.chainHasWebSocket(HUB)).toBe(true)
  })

  test('a chain in the disabled list has no indexer URL', async () => {
    const c = await load({ NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS: TERRA })
    expect(c.modeOf(TERRA)).toBe(SupportedChainIndexerMode.None)
    expect(c.getIndexerUrlForChainId(TERRA)).toBeUndefined()
  })

  test('with NEXT_PUBLIC_INDEXER_URL=none no chain has an indexer URL', async () => {
    const c = await load({ NEXT_PUBLIC_INDEXER_URL: 'none' })
    expect(c.getIndexerUrlForChainId(TERRA)).toBeUndefined()
    expect(c.getIndexerUrlForChainId(HUB)).toBeUndefined()
    expect(c.WEB_SOCKET_PUSHER_HOST).toBeUndefined()
    expect(c.chainHasWebSocket(TERRA)).toBe(false)
  })
})

describe('with an operator indexer for the Cosmos Hub', () => {
  test('tx mode passes both tx gates but not the default (all) gate', async () => {
    const c = await load({ NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer('tx') })

    expect(c.CHAIN_INDEXER_OVERRIDES).toEqual({
      [HUB]: { mode: 'tx', url: OPERATOR_URL },
    })
    expect(c.modeOf(HUB)).toBe(SupportedChainIndexerMode.Tx)
    expect(
      c.chainIsIndexed(
        HUB,
        SupportedChainIndexerMode.Tx,
        SupportedChainIndexerMode.All
      )
    ).toBe(true)
    expect(c.chainIsIndexed(HUB)).toBe(false)
    expect(
      c
        .getSupportedChains({
          indexer: [
            SupportedChainIndexerMode.Tx,
            SupportedChainIndexerMode.All,
          ],
        })
        .map((chain) => chain.chainId)
    ).toContain(HUB)

    // The operator's URL is used as is, without a chain ID segment.
    expect(c.getIndexerUrlForChainId(HUB)).toBe(OPERATOR_URL)

    // Other chains are unchanged.
    expect(c.modeOf(TERRA)).toBe(SupportedChainIndexerMode.Tx)
    expect(c.modeOf(ChainId.OsmosisMainnet)).toBe(
      (await load()).modeOf(ChainId.OsmosisMainnet)
    )
  })

  test('all mode passes the default gate', async () => {
    const c = await load({ NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer('all') })
    expect(c.modeOf(HUB)).toBe(SupportedChainIndexerMode.All)
    expect(c.chainIsIndexed(HUB)).toBe(true)
  })

  test('it stays on when DAO DAO indexer is turned off', async () => {
    const c = await load({
      NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer('tx'),
      NEXT_PUBLIC_INDEXER_URL: 'none',
    })
    expect(c.modeOf(HUB)).toBe(SupportedChainIndexerMode.Tx)
    expect(c.getIndexerUrlForChainId(HUB)).toBe(OPERATOR_URL)
    expect(c.modeOf(TERRA)).toBe(SupportedChainIndexerMode.None)
    expect(c.getIndexerUrlForChainId(TERRA)).toBeUndefined()
  })

  test('it can also replace DAO DAO indexer for an indexed chain', async () => {
    const c = await load({
      NEXT_PUBLIC_CHAIN_INDEXERS: JSON.stringify({
        [TERRA]: { mode: 'tx', url: 'https://terra.example.org/' },
      }),
    })
    expect(c.modeOf(TERRA)).toBe(SupportedChainIndexerMode.Tx)
    expect(c.getIndexerUrlForChainId(TERRA)).toBe('https://terra.example.org')
  })
})

describe('websocket for a chain with an operator indexer', () => {
  test('DAO DAO websocket is not trusted for it', async () => {
    const c = await load({ NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer() })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBe('ws.indexer.zone')
    expect(c.chainHasWebSocket(HUB)).toBe(false)
    expect(c.chainHasWebSocket(TERRA)).toBe(true)
  })

  test('the operator websocket is trusted for it', async () => {
    const c = await load({
      NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer(),
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: 'ws.example.org',
    })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBe('ws.example.org')
    expect(c.WEB_SOCKET_PUSHER_HOST_IS_CUSTOM).toBe(true)
    expect(c.chainHasWebSocket(HUB)).toBe(true)
  })

  test('a websocket turned off serves no chain', async () => {
    const c = await load({
      NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer(),
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: 'none',
    })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBeUndefined()
    expect(c.WEB_SOCKET_PUSHER_HOST_IS_CUSTOM).toBe(false)
    expect(c.chainHasWebSocket(HUB)).toBe(false)
    expect(c.chainHasWebSocket(TERRA)).toBe(false)
  })

  test('with DAO DAO indexer off, a custom websocket stays off without an operator indexer', async () => {
    const c = await load({
      NEXT_PUBLIC_INDEXER_URL: 'none',
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: 'ws.example.org',
    })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBeUndefined()
  })

  test('with DAO DAO indexer off, a custom websocket stays on with an operator indexer', async () => {
    const c = await load({
      NEXT_PUBLIC_INDEXER_URL: 'none',
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: 'ws.example.org',
      NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer(),
    })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBe('ws.example.org')
    expect(c.chainHasWebSocket(HUB)).toBe(true)
  })

  test('with DAO DAO indexer off, DAO DAO websocket stays off with an operator indexer', async () => {
    const c = await load({
      NEXT_PUBLIC_INDEXER_URL: 'none',
      NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer(),
    })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBeUndefined()
    expect(c.chainHasWebSocket(HUB)).toBe(false)
  })
})

describe('which chains the websocket serves', () => {
  const OPERATOR_WS = 'ws.example.org'

  test("daodao.zone's real configuration serves every chain", async () => {
    const c = await load({
      NEXT_PUBLIC_INDEXER_URL: 'https://indexer.daodao.zone',
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: 'ws.daodao.zone',
    })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBe('ws.daodao.zone')
    expect(c.chainHasWebSocket(TERRA)).toBe(true)
    expect(c.chainHasWebSocket(HUB)).toBe(true)
    expect(c.SUPPORTED_CHAINS.length).toBeGreaterThan(0)
    for (const { chainId } of c.SUPPORTED_CHAINS) {
      expect([chainId, c.chainHasWebSocket(chainId)]).toEqual([chainId, true])
    }
  })

  test('an operator websocket does not serve chains on DAO DAO indexer', async () => {
    const c = await load({ NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: OPERATOR_WS })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBe(OPERATOR_WS)
    expect(c.chainHasWebSocket(TERRA)).toBe(false)
    expect(c.chainHasWebSocket(HUB)).toBe(false)
  })

  test('a mixed deployment relies on the operator websocket only for its own indexer', async () => {
    const c = await load({
      NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer(),
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: OPERATOR_WS,
    })
    expect(c.chainHasWebSocket(HUB)).toBe(true)
    expect(c.chainHasWebSocket(TERRA)).toBe(false)
  })

  test('a fully self-hosted deployment is served on every chain', async () => {
    const c = await load({
      NEXT_PUBLIC_INDEXER_URL: OPERATOR_URL,
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: OPERATOR_WS,
    })
    expect(c.chainHasWebSocket(TERRA)).toBe(true)
    expect(c.chainHasWebSocket(HUB)).toBe(true)
  })

  test('DAO DAO websocket does not serve an operator indexer URL', async () => {
    const c = await load({ NEXT_PUBLIC_INDEXER_URL: OPERATOR_URL })
    expect(c.WEB_SOCKET_PUSHER_HOST).toBe('ws.indexer.zone')
    expect(c.chainHasWebSocket(TERRA)).toBe(false)
  })

  test('an entry pointing at DAO DAO indexer is served by DAO DAO websocket', async () => {
    const entry = hubIndexer('tx', 'https://indexer.daodao.zone/cosmoshub-4')
    const daoDao = await load({ NEXT_PUBLIC_CHAIN_INDEXERS: entry })
    expect(daoDao.chainHasWebSocket(HUB)).toBe(true)

    const operator = await load({
      NEXT_PUBLIC_CHAIN_INDEXERS: entry,
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: OPERATOR_WS,
    })
    expect(operator.chainHasWebSocket(HUB)).toBe(false)
  })

  test('a chain with its indexer turned off', async () => {
    const daoDao = await load({ NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS: TERRA })
    expect(daoDao.chainHasWebSocket(TERRA)).toBe(true)

    const operator = await load({
      NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS: TERRA,
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: OPERATOR_WS,
    })
    expect(operator.chainHasWebSocket(TERRA)).toBe(false)
  })
})

describe('invalid operator indexers fail at load', () => {
  test.each([
    [
      'an unknown chain ID',
      { 'not-a-chain-1': { mode: 'tx', url: OPERATOR_URL } },
    ],
    [
      'a governance-only chain',
      { 'akashnet-2': { mode: 'tx', url: OPERATOR_URL } },
    ],
  ])('%s', async (_, value) => {
    await expect(
      load({ NEXT_PUBLIC_CHAIN_INDEXERS: JSON.stringify(value) })
    ).rejects.toThrow(
      'Invalid NEXT_PUBLIC_CHAIN_INDEXERS: not supported chain IDs'
    )
  })

  test('a chain also in the disabled list', async () => {
    await expect(
      load({
        NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer(),
        NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS: HUB,
      })
    ).rejects.toThrow(
      'Invalid NEXT_PUBLIC_CHAIN_INDEXERS: cosmoshub-4 also listed in NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS'
    )
  })

  test('an invalid value', async () => {
    await expect(
      load({ NEXT_PUBLIC_CHAIN_INDEXERS: hubIndexer('none') })
    ).rejects.toThrow('Invalid NEXT_PUBLIC_CHAIN_INDEXERS')
  })
})

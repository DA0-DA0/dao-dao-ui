import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { ChainId, SupportedChainIndexerMode } from '@dao-dao/types'

// Loading the chain and client modules fresh for each test is slow.
vi.setConfig({ testTimeout: 60_000 })

const HUB = ChainId.CosmosHubMainnet
const TERRA = ChainId.TerraMainnet
const OPERATOR_URL = 'https://indexer.example.org'
const HUB_INDEXER = JSON.stringify({ [HUB]: { mode: 'tx', url: OPERATOR_URL } })

const formula = {
  type: 'contract',
  address: 'contract1dao',
  formula: 'daoCore/config',
} as const

type Responder = (url: string) => Response

// Load the indexer client, the indexer queries and the stats queries with the
// real chain list (supported chains are empty when NODE_ENV is 'test'), the
// given settings and a fetch stub that answers with `respond`.
const load = async (
  env: Record<string, string>,
  respond: Responder = () => new Response('42', { status: 200 })
) => {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('NEXT_PUBLIC_MAINNET', 'true')
  vi.stubEnv('NEXT_PUBLIC_INDEXER_URL', '')
  vi.stubEnv('NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS', '')
  vi.stubEnv('NEXT_PUBLIC_CHAIN_INDEXERS', '')
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value)
  }
  const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
    respond(String(input))
  )
  vi.stubGlobal('fetch', fetchMock)

  const { queryIndexer, queryIndexerUpStatus } = await import(
    '../../indexer/query'
  )
  const { IndexerBehindError, fetchIndexerQuery, isIndexerCaughtUp } =
    await import('./indexer')
  const { statsQueries } = await import('./misc')
  const urls = () => fetchMock.mock.calls.map(([input]) => String(input))
  return {
    queryIndexer,
    queryIndexerUpStatus,
    IndexerBehindError,
    fetchIndexerQuery,
    isIndexerCaughtUp,
    statsQueries,
    fetchMock,
    urls,
  }
}

const runStats = (
  statsQueries: (typeof import('./misc'))['statsQueries'],
  chainId: string
) =>
  new QueryClient().fetchQuery(
    statsQueries.metric({ chainId, metric: 'daos', mode: 'all' })
  )

const makeQueryClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
  vi.restoreAllMocks()
})

describe('with no operator indexer (default)', () => {
  test('a chain without an indexer is never requested', async () => {
    const { queryIndexer, queryIndexerUpStatus, fetchMock } = await load({})

    await expect(queryIndexerUpStatus({ chainId: HUB })).rejects.toThrow(
      'No indexer for chain'
    )
    await expect(
      queryIndexer({
        chainId: HUB,
        ...formula,
        allowedModes: [
          SupportedChainIndexerMode.Tx,
          SupportedChainIndexerMode.All,
        ],
      })
    ).rejects.toThrow('No indexer for chain')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('request URLs to DAO DAO indexer are unchanged', async () => {
    const { queryIndexer, queryIndexerUpStatus, urls } = await load({}, () =>
      json({ caughtUp: true })
    )

    await queryIndexerUpStatus({ chainId: TERRA })
    await queryIndexer({
      chainId: TERRA,
      ...formula,
      allowedModes: [SupportedChainIndexerMode.Tx],
    })

    expect(urls()).toEqual([
      'https://indexer.daodao.zone/phoenix-1/up',
      'https://indexer.daodao.zone/phoenix-1/contract/contract1dao/daoCore/config?',
    ])
  })

  test('the home page count for a chain without an indexer still uses DAO DAO indexer', async () => {
    const { statsQueries, urls } = await load({})
    await expect(runStats(statsQueries, HUB)).resolves.toBe(42)
    expect(urls()).toEqual([
      'https://indexer.daodao.zone/cosmoshub-4/generic/_/stats/daos',
    ])
  })
})

describe('with an operator indexer (tx) for the Cosmos Hub', () => {
  test('up status and formulas go to the operator URL without a chain ID', async () => {
    const { queryIndexer, queryIndexerUpStatus, urls } = await load(
      { NEXT_PUBLIC_CHAIN_INDEXERS: HUB_INDEXER },
      () => json({ caughtUp: true })
    )

    await expect(queryIndexerUpStatus({ chainId: HUB })).resolves.toEqual({
      caughtUp: true,
    })
    await queryIndexer({
      chainId: HUB,
      ...formula,
      allowedModes: [SupportedChainIndexerMode.Tx],
    })

    expect(urls()).toEqual([
      `${OPERATOR_URL}/up`,
      `${OPERATOR_URL}/contract/contract1dao/daoCore/config?`,
    ])
  })

  test('queries that need the all mode are still not sent', async () => {
    const { queryIndexer, fetchMock } = await load({
      NEXT_PUBLIC_CHAIN_INDEXERS: HUB_INDEXER,
    })
    await expect(queryIndexer({ chainId: HUB, ...formula })).rejects.toThrow(
      'No indexer for chain'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('other chains still use DAO DAO indexer', async () => {
    const { queryIndexerUpStatus, urls } = await load(
      { NEXT_PUBLIC_CHAIN_INDEXERS: HUB_INDEXER },
      () => json({ caughtUp: true })
    )
    await queryIndexerUpStatus({ chainId: TERRA })
    expect(urls()).toEqual(['https://indexer.daodao.zone/phoenix-1/up'])
  })

  test('the home page count uses the operator URL', async () => {
    const { statsQueries, urls } = await load({
      NEXT_PUBLIC_CHAIN_INDEXERS: HUB_INDEXER,
    })
    await expect(runStats(statsQueries, HUB)).resolves.toBe(42)
    expect(urls()).toEqual([`${OPERATOR_URL}/generic/_/stats/daos`])
  })

  test('it works with DAO DAO indexer turned off', async () => {
    const { queryIndexerUpStatus, statsQueries, urls } = await load(
      {
        NEXT_PUBLIC_CHAIN_INDEXERS: HUB_INDEXER,
        NEXT_PUBLIC_INDEXER_URL: 'none',
      },
      () => json({ caughtUp: true })
    )
    await queryIndexerUpStatus({ chainId: HUB })
    await expect(queryIndexerUpStatus({ chainId: TERRA })).rejects.toThrow(
      'No indexer for chain'
    )
    await expect(runStats(statsQueries, TERRA)).resolves.toBe(null)
    expect(urls()).toEqual([`${OPERATOR_URL}/up`])
  })
})

describe('graceful fallback when the operator indexer is down or behind', () => {
  const browserQuery = async (respond: Responder) => {
    const loaded = await load(
      { NEXT_PUBLIC_CHAIN_INDEXERS: HUB_INDEXER },
      respond
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // Behave like the browser.
    vi.stubGlobal('window', {})
    return loaded
  }
  const hubFormula = {
    chainId: HUB,
    ...formula,
    allowedModes: [SupportedChainIndexerMode.Tx],
  }

  test('an unreachable indexer is treated as behind and the formula is not requested', async () => {
    const { isIndexerCaughtUp, fetchIndexerQuery, IndexerBehindError, urls } =
      await browserQuery(() => new Response('', { status: 530 }))

    await expect(isIndexerCaughtUp({ chainId: HUB })).resolves.toBe(false)
    await expect(
      fetchIndexerQuery(makeQueryClient(), hubFormula)
    ).rejects.toThrow(IndexerBehindError)
    expect(urls().every((url) => url === `${OPERATOR_URL}/up`)).toBe(true)
  })

  test('an indexer that is behind is treated as behind', async () => {
    const { isIndexerCaughtUp, fetchIndexerQuery, IndexerBehindError, urls } =
      await browserQuery(() => json({ caughtUp: false }, 412))

    await expect(isIndexerCaughtUp({ chainId: HUB })).resolves.toBe(false)
    await expect(
      fetchIndexerQuery(makeQueryClient(), hubFormula)
    ).rejects.toThrow(IndexerBehindError)
    expect(urls().every((url) => url === `${OPERATOR_URL}/up`)).toBe(true)
  })

  test('a caught up indexer answers the formula', async () => {
    const { fetchIndexerQuery, urls } = await browserQuery((url) =>
      url.endsWith('/up') ? json({ caughtUp: true }) : json({ name: 'DAO' })
    )

    await expect(
      fetchIndexerQuery(makeQueryClient(), hubFormula)
    ).resolves.toEqual({ name: 'DAO' })
    expect(urls()).toEqual([
      `${OPERATOR_URL}/up`,
      `${OPERATOR_URL}/contract/contract1dao/daoCore/config?`,
    ])
  })
})

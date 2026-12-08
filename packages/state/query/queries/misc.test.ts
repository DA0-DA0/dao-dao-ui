import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, test, vi } from 'vitest'

// Loading the chain and client modules fresh for each test is slow.
vi.setConfig({ testTimeout: 60_000 })

import { ChainId } from '@dao-dao/types'

// Load the stats queries and the indexer client with the real chain list
// (supported chains are empty when NODE_ENV is 'test') and the given indexer
// settings.
const load = async (env: Record<string, string>) => {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('NEXT_PUBLIC_MAINNET', 'true')
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value)
  }
  const fetchMock = vi.fn(
    async () => new Response('42', { status: 200 }) as Response
  )
  vi.stubGlobal('fetch', fetchMock)

  const { statsQueries } = await import('./misc')
  const { queryIndexer, queryIndexerUpStatus } = await import(
    '../../indexer/query'
  )
  return { statsQueries, queryIndexer, queryIndexerUpStatus, fetchMock }
}

const runStats = (
  statsQueries: (typeof import('./misc'))['statsQueries'],
  chainId: string
) =>
  new QueryClient().fetchQuery(
    statsQueries.metric({ chainId, metric: 'daos', mode: 'all' })
  )

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('with the indexer turned off (NEXT_PUBLIC_INDEXER_URL=none)', () => {
  test('home page stats make no request', async () => {
    const { statsQueries, fetchMock } = await load({
      NEXT_PUBLIC_INDEXER_URL: 'none',
    })
    await expect(runStats(statsQueries, ChainId.JunoMainnet)).resolves.toBe(
      null
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('indexer queries throw without a request', async () => {
    const { queryIndexer, queryIndexerUpStatus, fetchMock } = await load({
      NEXT_PUBLIC_INDEXER_URL: 'none',
    })
    await expect(
      queryIndexer({
        chainId: ChainId.TerraMainnet,
        type: 'contract',
        address: 'terra1dao',
        formula: 'daoCore/config',
      })
    ).rejects.toThrow('No indexer for chain')
    await expect(
      queryIndexerUpStatus({ chainId: ChainId.TerraMainnet })
    ).rejects.toThrow('No indexer for chain')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('with the indexer turned off for one chain', () => {
  test('home page stats skip that chain only', async () => {
    const { statsQueries, fetchMock } = await load({
      NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS: ChainId.TerraMainnet,
    })
    await expect(runStats(statsQueries, ChainId.TerraMainnet)).resolves.toBe(
      null
    )
    expect(fetchMock).not.toHaveBeenCalled()

    await expect(runStats(statsQueries, ChainId.JunoMainnet)).resolves.toBe(42)
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})

describe('with the default indexer', () => {
  test('home page stats query DAO DAO indexer', async () => {
    const { statsQueries, fetchMock } = await load({
      NEXT_PUBLIC_INDEXER_URL: '',
    })
    await expect(runStats(statsQueries, ChainId.JunoMainnet)).resolves.toBe(42)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://indexer.daodao.zone/juno-1/generic/_/stats/daos',
      expect.anything()
    )
  })

  test('a custom indexer URL is used', async () => {
    const { statsQueries, fetchMock } = await load({
      NEXT_PUBLIC_INDEXER_URL: 'https://indexer.example.org/',
    })
    await expect(runStats(statsQueries, ChainId.JunoMainnet)).resolves.toBe(42)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://indexer.example.org/juno-1/generic/_/stats/daos',
      expect.anything()
    )
  })
})

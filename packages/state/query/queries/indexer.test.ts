import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { ChainId } from '@dao-dao/types'
import { CommonError } from '@dao-dao/utils'

const mocks = vi.hoisted(() => ({
  queryIndexer: vi.fn(),
  queryIndexerUpStatus: vi.fn(),
}))

vi.mock('../../indexer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../indexer')>()),
  queryIndexer: mocks.queryIndexer,
  queryIndexerUpStatus: mocks.queryIndexerUpStatus,
}))

import {
  IndexerBehindError,
  fetchIndexerQuery,
  indexerQueries,
  isIndexerCaughtUp,
} from './indexer'

const chainId = ChainId.TerraMainnet
const options = {
  chainId,
  type: 'contract',
  address: 'terra1proposalmodule',
  formula: 'daoProposalSingle/config',
} as const

const makeQueryClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.queryIndexer.mockResolvedValue({ from: 'indexer' })
  // Behave like the browser by default.
  vi.stubGlobal('window', {})
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('when the indexer up status check fails', () => {
  beforeEach(() => {
    mocks.queryIndexerUpStatus.mockRejectedValue(
      new Error('Error querying indexer up status: 530')
    )
  })

  test('the indexer is treated as behind', async () => {
    await expect(isIndexerCaughtUp({ chainId })).resolves.toBe(false)
  })

  test('indexer queries with a fallback throw the indexer behind error so the caller falls back', async () => {
    const queryClient = makeQueryClient()

    await expect(fetchIndexerQuery(queryClient, options)).rejects.toThrow(
      IndexerBehindError
    )
    expect(mocks.queryIndexer).not.toHaveBeenCalled()
  })

  test('the failed up status is cached instead of refetched per query', async () => {
    const queryClient = makeQueryClient()

    await expect(fetchIndexerQuery(queryClient, options)).rejects.toThrow(
      IndexerBehindError
    )
    await expect(
      queryClient.fetchQuery(
        indexerQueries.queryContract({
          chainId,
          contractAddress: 'terra1othermodule',
          formula: 'daoProposalSingle/proposalCount',
        })
      )
    ).rejects.toThrow(IndexerBehindError)

    expect(mocks.queryIndexerUpStatus).toHaveBeenCalledTimes(1)
  })

  test('on the server, queries go to the indexer and fail with a readable error when it is down', async () => {
    vi.unstubAllGlobals()
    mocks.queryIndexer.mockRejectedValue(
      new Error('Error querying indexer for /path: 530')
    )

    await expect(fetchIndexerQuery(makeQueryClient(), options)).rejects.toThrow(
      'Error querying indexer for /path: 530'
    )

    // Unless the caller asks to fall back on the server too.
    await expect(
      fetchIndexerQuery(makeQueryClient(), { ...options, throwOnServer: true })
    ).rejects.toThrow(IndexerBehindError)
  })

  test('indexer queries without a fallback still query the indexer', async () => {
    await expect(
      fetchIndexerQuery(makeQueryClient(), { ...options, noFallback: true })
    ).resolves.toEqual({ from: 'indexer' })
    expect(mocks.queryIndexerUpStatus).not.toHaveBeenCalled()
  })
})

test('the no indexer error is preserved', async () => {
  mocks.queryIndexerUpStatus.mockRejectedValue(
    new Error(CommonError.NoIndexerForChain)
  )

  await expect(isIndexerCaughtUp({ chainId })).rejects.toThrow(
    CommonError.NoIndexerForChain
  )
})

test('a reachable indexer reports its caught up status', async () => {
  mocks.queryIndexerUpStatus.mockResolvedValue({ caughtUp: true })
  await expect(isIndexerCaughtUp({ chainId })).resolves.toBe(true)
  await expect(fetchIndexerQuery(makeQueryClient(), options)).resolves.toEqual({
    from: 'indexer',
  })

  mocks.queryIndexerUpStatus.mockResolvedValue({ caughtUp: false })
  await expect(isIndexerCaughtUp({ chainId })).resolves.toBe(false)
})

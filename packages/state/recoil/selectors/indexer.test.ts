import { snapshot_UNSTABLE } from 'recoil'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import {
  ChainId,
  IndexerFormulaType,
  SupportedChainIndexerMode,
} from '@dao-dao/types'

const mocks = vi.hoisted(() => ({
  queryIndexer: vi.fn(),
  queryIndexerUpStatus: vi.fn(),
}))

// SUPPORTED_CHAINS is empty when NODE_ENV is 'test', so no chain would be
// indexed. Mirror the production indexer modes of the chains used below: Terra
// is fully indexed, THORChain has no indexer.
const CHAIN_INDEXER_MODES: Partial<Record<string, SupportedChainIndexerMode>> =
  {
    [ChainId.TerraMainnet]: SupportedChainIndexerMode.All,
    [ChainId.ThorchainMainnet]: SupportedChainIndexerMode.None,
  }

vi.mock('@dao-dao/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dao-dao/utils')>()),
  chainIsIndexed: (
    chainId: string,
    ...allowedModes: SupportedChainIndexerMode[]
  ) => {
    const mode = CHAIN_INDEXER_MODES[chainId]
    return (
      mode !== undefined &&
      (allowedModes.length
        ? allowedModes
        : [SupportedChainIndexerMode.All]
      ).includes(mode)
    )
  },
}))

vi.mock('../../indexer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../indexer')>()),
  queryIndexer: mocks.queryIndexer,
  queryIndexerUpStatus: mocks.queryIndexerUpStatus,
}))

import { indexerUpStatusSelector, queryIndexerSelector } from './indexer'

const upStatusError = new Error('Error querying indexer up status: 530')

const terraQuery = (options: { id?: number; noFallback?: boolean } = {}) =>
  queryIndexerSelector({
    type: IndexerFormulaType.Contract,
    address: 'terra1proposalmodule',
    chainId: ChainId.TerraMainnet,
    formula: 'daoProposalSingle/reverseProposals',
    ...options,
  })

// Recoil caches selector values globally, not per snapshot, so every test uses
// its own refresh ID to load the up status fresh.
let nextId = 0
const freshId = () => ++nextId

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.queryIndexerUpStatus.mockResolvedValue({ caughtUp: true })
  mocks.queryIndexer.mockResolvedValue([])
})

test('skips every indexer operation when the configured mode is None', async () => {
  const value = await snapshot_UNSTABLE().getPromise(
    queryIndexerSelector({
      type: IndexerFormulaType.Contract,
      address: 'thor1proposalmodule',
      chainId: ChainId.ThorchainMainnet,
      formula: 'daoProposalSingle/reverseProposals',
      allowedModes: [
        SupportedChainIndexerMode.Tx,
        SupportedChainIndexerMode.All,
      ],
    })
  )

  expect(value).toBeNull()
  expect(mocks.queryIndexerUpStatus).not.toHaveBeenCalled()
  expect(mocks.queryIndexer).not.toHaveBeenCalled()
})

describe('when the indexer up status check fails', () => {
  beforeEach(() => {
    mocks.queryIndexerUpStatus.mockRejectedValue(upStatusError)
  })

  test('indexer queries with a fallback resolve null instead of erroring', async () => {
    const snapshot = snapshot_UNSTABLE()

    await expect(
      snapshot.getPromise(terraQuery({ id: freshId() }))
    ).resolves.toBeNull()
    expect(mocks.queryIndexer).not.toHaveBeenCalled()
  })

  test('the failed up status is cached instead of refetched per query', async () => {
    const snapshot = snapshot_UNSTABLE()
    const id = freshId()

    await snapshot.getPromise(terraQuery({ id }))
    await snapshot.getPromise(
      queryIndexerSelector({
        type: IndexerFormulaType.Contract,
        address: 'terra1othermodule',
        chainId: ChainId.TerraMainnet,
        formula: 'daoProposalSingle/proposalCount',
        id,
      })
    )

    expect(mocks.queryIndexerUpStatus).toHaveBeenCalledTimes(1)
  })

  test('changing the refresh ID retries the up status', async () => {
    const snapshot = snapshot_UNSTABLE()

    await expect(
      snapshot.getPromise(terraQuery({ id: freshId() }))
    ).resolves.toBeNull()

    mocks.queryIndexerUpStatus.mockResolvedValue({ caughtUp: true })
    mocks.queryIndexer.mockResolvedValue(['proposal'])
    await expect(
      snapshot.getPromise(terraQuery({ id: freshId() }))
    ).resolves.toEqual(['proposal'])
  })

  test('indexer queries without a fallback still query the indexer', async () => {
    mocks.queryIndexer.mockResolvedValue(['proposal'])

    await expect(
      snapshot_UNSTABLE().getPromise(
        terraQuery({ id: freshId(), noFallback: true })
      )
    ).resolves.toEqual(['proposal'])
    expect(mocks.queryIndexerUpStatus).not.toHaveBeenCalled()
  })

  test('the up status selector used by the status page keeps the real error', async () => {
    const snapshot = snapshot_UNSTABLE()

    // Load the fallback path first to make sure it does not hide the error.
    await snapshot.getPromise(terraQuery({ id: freshId() }))

    await expect(
      snapshot.getPromise(
        indexerUpStatusSelector({ chainId: ChainId.TerraMainnet })
      )
    ).rejects.toThrow('Error querying indexer up status: 530')
  })
})

test('indexer queries with a fallback resolve null while the indexer is behind', async () => {
  mocks.queryIndexerUpStatus.mockResolvedValue({ caughtUp: false })

  await expect(
    snapshot_UNSTABLE().getPromise(terraQuery({ id: freshId() }))
  ).resolves.toBeNull()
  expect(mocks.queryIndexerUpStatus).toHaveBeenCalledTimes(1)
  expect(mocks.queryIndexer).not.toHaveBeenCalled()
})

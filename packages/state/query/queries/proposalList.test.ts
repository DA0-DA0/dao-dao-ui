import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { ChainId, SupportedChainIndexerMode } from '@dao-dao/types'
import { makeDependencyTrackedQueryClient } from '@dao-dao/utils'

const mocks = vi.hoisted(() => ({
  queryContractSmart: vi.fn(),
}))

// SUPPORTED_CHAINS is empty when NODE_ENV is 'test', so mirror the indexer
// modes this test needs: Juno reads proposals straight from the chain,
// Stargaze is indexed.
const CHAIN_INDEXER_MODES: Partial<Record<string, SupportedChainIndexerMode>> =
  {
    [ChainId.JunoMainnet]: SupportedChainIndexerMode.None,
    [ChainId.StargazeMainnet]: SupportedChainIndexerMode.All,
    [ChainId.SecretMainnet]: SupportedChainIndexerMode.None,
  }

vi.mock('@dao-dao/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dao-dao/utils')>()),
  getCosmWasmClientForChainId: async () => ({
    queryContractSmart: mocks.queryContractSmart,
  }),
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

import { daoProposalMultipleQueries } from './contracts/DaoProposalMultiple'
import { daoProposalSingleV2Queries } from './contracts/DaoProposalSingle.v2'
import { seedProposalQueriesFromList } from './proposalList'

const contractAddress = 'juno1proposalmodule'

// A page of 30 proposals as returned by `reverse_proposals`.
const page = Array.from({ length: 30 }, (_, index) => {
  const id = 30 - index
  return {
    id,
    proposal: {
      title: `Proposal ${id}`,
      start_height: 1_000 + id,
      status: 'executed',
    },
  }
}) as any[]

// The app's query client, with its default 60 second stale time.
const makeClient = () =>
  makeDependencyTrackedQueryClient(undefined, {
    queries: { retry: false },
  })

// Load each listed proposal the way each proposal line does, returning the
// number of contract queries it took.
const loadEachProposal = async (
  client: ReturnType<typeof makeClient>,
  queries: typeof daoProposalSingleV2Queries | typeof daoProposalMultipleQueries
) => {
  const before = mocks.queryContractSmart.mock.calls.length
  const results = await Promise.all(
    page.map(({ id }) =>
      client.fetchQuery<unknown>(
        queries.proposal({
          chainId: ChainId.JunoMainnet,
          contractAddress,
          args: { proposalId: id },
        }) as any
      )
    )
  )
  return {
    results,
    calls: mocks.queryContractSmart.mock.calls.length - before,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  // The per-proposal query logs the missing indexer before using the chain.
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // Answer each per-proposal contract query with the matching list item.
  mocks.queryContractSmart.mockImplementation(
    async (_address: string, msg: any) =>
      page.find(({ id }) => id === msg.proposal?.proposal_id)
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each([
  ['single', daoProposalSingleV2Queries],
  ['multiple', daoProposalMultipleQueries],
] as const)('%s choice', (type, queries) => {
  test('without seeding, each listed proposal costs one contract query', async () => {
    const { results, calls } = await loadEachProposal(makeClient(), queries)
    expect(calls).toBe(30)
    expect(results).toEqual(page)
  })

  test('seeding from the list removes every per-proposal query', async () => {
    const client = makeClient()
    expect(
      seedProposalQueriesFromList(client.queryClient, {
        chainId: ChainId.JunoMainnet,
        contractAddress,
        type,
        proposals: page,
      })
    ).toBe(30)

    const { results, calls } = await loadEachProposal(client, queries)
    expect(calls).toBe(0)
    expect(results).toEqual(page)
  })

  test('seeded proposals are refetched once stale', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const client = makeClient()
    seedProposalQueriesFromList(client.queryClient, {
      chainId: ChainId.JunoMainnet,
      contractAddress,
      type,
      proposals: page,
    })

    vi.setSystemTime(Date.now() + 61_000)

    const { calls } = await loadEachProposal(client, queries)
    expect(calls).toBe(30)
    expect(mocks.queryContractSmart).toHaveBeenCalledWith(contractAddress, {
      proposal: { proposal_id: 30 },
    })
  })

  test('cached proposals are not overwritten', async () => {
    const client = makeClient()
    const options = queries.proposal({
      chainId: ChainId.JunoMainnet,
      contractAddress,
      args: { proposalId: 30 },
    })
    const cached = { id: 30, proposal: { title: 'Already loaded' } } as any
    client.queryClient.setQueryData(options.queryKey, cached)

    expect(
      seedProposalQueriesFromList(client.queryClient, {
        chainId: ChainId.JunoMainnet,
        contractAddress,
        type,
        proposals: page,
      })
    ).toBe(29)
    expect(client.queryClient.getQueryData(options.queryKey)).toBe(cached)
  })

  test.each([ChainId.StargazeMainnet, ChainId.SecretMainnet])(
    'does not seed on %s',
    (chainId) => {
      const client = makeClient()
      expect(
        seedProposalQueriesFromList(client.queryClient, {
          chainId,
          contractAddress,
          type,
          proposals: page,
        })
      ).toBe(0)
      expect(client.queryClient.getQueryCache().getAll()).toHaveLength(0)
    }
  )
})

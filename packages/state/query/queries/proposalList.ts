import { DataTag, QueryClient, QueryKey } from '@tanstack/react-query'

import { SupportedChainIndexerMode } from '@dao-dao/types'
import { ProposalResponse as SingleChoiceV1ProposalResponse } from '@dao-dao/types/contracts/CwProposalSingle.v1'
import { ProposalResponse as MultipleChoiceProposalResponse } from '@dao-dao/types/contracts/DaoProposalMultiple'
import { ProposalResponse as SingleChoiceProposalResponse } from '@dao-dao/types/contracts/DaoProposalSingle.v2'
import { isSecretNetwork } from '@dao-dao/utils'

import { isIndexerQuerySupported } from '../../indexer'
import { daoProposalMultipleQueries } from './contracts/DaoProposalMultiple'
import { daoProposalSingleV2Queries } from './contracts/DaoProposalSingle.v2'

export type SeedProposalQueriesOptions = {
  chainId: string
  /**
   * The proposal module address.
   */
  contractAddress: string
} & (
  | {
      type: 'single'
      /**
       * Proposals from a single choice `list_proposals` or `reverse_proposals`
       * contract query. V1 modules are included: their per-proposal query
       * uses the same key and returns the same V1 contract response.
       */
      proposals: readonly (
        | SingleChoiceProposalResponse
        | SingleChoiceV1ProposalResponse
      )[]
    }
  | {
      type: 'multiple'
      /**
       * Proposals from a multiple choice `list_proposals` or
       * `reverse_proposals` contract query.
       */
      proposals: readonly MultipleChoiceProposalResponse[]
    }
)

/**
 * Seed the per-proposal queries that proposal lines and pages use (the
 * proposal module's `getProposalQuery`) from a proposal list response, so each
 * listed proposal is not queried again right after the list loads.
 *
 * Only runs on chains whose proposals are read straight from the chain. There,
 * each list item is exactly what the per-proposal contract query returns. On
 * indexed chains the per-proposal query reads the indexer, which adds dates the
 * list may not carry, so those queries are left alone.
 *
 * Proposals that already have cached data are not touched. Seeded data gets the
 * current time, so the normal stale time still refetches it later.
 *
 * Returns the number of proposals seeded.
 */
export const seedProposalQueriesFromList = (
  queryClient: QueryClient,
  options: SeedProposalQueriesOptions
): number => {
  const { chainId, contractAddress } = options

  if (
    // Secret modules use their own per-proposal queries.
    isSecretNetwork(chainId) ||
    isIndexerQuerySupported({
      chainId,
      allowedModes: [
        SupportedChainIndexerMode.Tx,
        SupportedChainIndexerMode.All,
      ],
    })
  ) {
    return 0
  }

  let seeded = 0
  const seed = <T>(queryKey: DataTag<QueryKey, T, Error>, proposal: T) => {
    if (queryClient.getQueryData(queryKey) === undefined) {
      queryClient.setQueryData(queryKey, proposal)
      seeded++
    }
  }

  if (options.type === 'single') {
    options.proposals.forEach((proposal) =>
      seed(
        daoProposalSingleV2Queries.proposal({
          chainId,
          contractAddress,
          args: {
            proposalId: proposal.id,
          },
        }).queryKey,
        // V1 modules use this query too, which types their responses as V2.
        proposal as SingleChoiceProposalResponse
      )
    )
  } else {
    options.proposals.forEach((proposal) =>
      seed(
        daoProposalMultipleQueries.proposal({
          chainId,
          contractAddress,
          args: {
            proposalId: proposal.id,
          },
        }).queryKey,
        proposal
      )
    )
  }

  return seeded
}

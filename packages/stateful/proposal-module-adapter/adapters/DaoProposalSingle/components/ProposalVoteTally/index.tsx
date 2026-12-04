import { chainQueries } from '@dao-dao/state'
import { PreProposeModuleType, ProposalStatusEnum } from '@dao-dao/types'

import { SuspenseLoader } from '../../../../../components'
import { useQueryLoadingDataWithError } from '../../../../../hooks'
import { useProposalModuleAdapterOptions } from '../../../../react'
import { useLoadingProposal, useLoadingVotesInfo } from '../../hooks'
import {
  ProposalVoteTallyLoader,
  ProposalVoteTally as StatelessProposalVoteTally,
} from './ProposalVoteTally'
import { getEarlyPassWindow, getIndividualVotes } from './utils'

export const ProposalVoteTally = () => {
  const loadingProposal = useLoadingProposal()
  const loadingVotesInfo = useLoadingVotesInfo()

  const {
    proposalModule: { prePropose },
    chain: { chainId },
  } = useProposalModuleAdapterOptions()
  const isPreProposeApproverProposal =
    prePropose?.type === PreProposeModuleType.Approver

  // Used to tell whether a minimum voting period in blocks has ended. Until it
  // loads, the tally says which block it ends at.
  const loadingBlockHeight = useQueryLoadingDataWithError(
    chainQueries.block({
      chainId,
    }),
    (block) => block.header.height
  )
  const currentBlockHeight =
    !loadingBlockHeight.loading && !loadingBlockHeight.errored
      ? loadingBlockHeight.data
      : undefined

  return (
    <SuspenseLoader
      fallback={
        <ProposalVoteTallyLoader
          isPreProposeApproverProposal={isPreProposeApproverProposal}
        />
      }
      forceFallback={loadingProposal.loading || loadingVotesInfo.loading}
    >
      {!loadingProposal.loading && !loadingVotesInfo.loading && (
        <StatelessProposalVoteTally
          earlyPassWindow={getEarlyPassWindow({
            allowRevoting: loadingProposal.data.allow_revoting,
            minVotingPeriod: loadingProposal.data.min_voting_period,
            expiration: loadingProposal.data.expiration,
            currentBlockHeight,
          })}
          individualVotes={getIndividualVotes(loadingProposal.data)}
          isPreProposeApproverProposal={isPreProposeApproverProposal}
          open={loadingProposal.data.status === ProposalStatusEnum.Open}
          votesInfo={loadingVotesInfo.data}
        />
      )}
    </SuspenseLoader>
  )
}

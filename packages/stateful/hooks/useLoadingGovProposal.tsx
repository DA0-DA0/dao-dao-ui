import { useTranslation } from 'react-i18next'

import { chainQueries } from '@dao-dao/state'
import {
  useConfiguredChainContext,
  useLoadingGovProposalTimestampInfo,
} from '@dao-dao/stateless'
import {
  GovProposalVersion,
  GovProposalVotesInfo,
  GovProposalWithMetadata,
  LoadingData,
  ProcessedTQType,
} from '@dao-dao/types'
import {
  formatPercentOf100,
  getGovProposalThreshold,
  isGovThresholdReached,
  isGovVetoReached,
} from '@dao-dao/utils'

import { useQueryLoadingDataWithError } from './query'
import { useLoadingGovProposalWalletVoteInfo } from './useLoadingGovProposalWalletVoteInfo'

// Returns a proposal wrapped in a LoadingData object to allow the UI to respond
// to its loading state.
export const useLoadingGovProposal = (
  proposalId: string | number
): LoadingData<GovProposalWithMetadata> => {
  const { t } = useTranslation()
  const { chain } = useConfiguredChainContext()

  const loadingProposal = useQueryLoadingDataWithError(
    chainQueries.govProposal({
      chainId: chain.chainId,
      proposalId: Number(proposalId),
    })
  )

  const loadingProposalTally = useQueryLoadingDataWithError(
    chainQueries.govProposalTally({
      chainId: chain.chainId,
      proposalId: Number(proposalId),
    })
  )

  const loadingGovParams = useQueryLoadingDataWithError(
    chainQueries.govParams({
      chainId: chain.chainId,
    })
  )

  const loadingTotalNativeStakedBalance = useQueryLoadingDataWithError(
    chainQueries.totalNativeStakedBalance({
      chainId: chain.chainId,
    })
  )

  // Throw error if data fails to load.
  if (
    loadingProposal.errored ||
    loadingProposalTally.errored ||
    loadingGovParams.errored ||
    loadingTotalNativeStakedBalance.errored
  ) {
    throw new Error(t('error.loadingData'))
  }

  const loadingTimestampInfo = useLoadingGovProposalTimestampInfo(
    loadingProposal.loading ? undefined : loadingProposal.data?.proposal
  )

  const walletVoteInfo = useLoadingGovProposalWalletVoteInfo(proposalId)

  // Since an error will be thrown on a selector error, this .data check is just
  // a typecheck. It will not return loading forever if the selector fails.
  if (
    loadingProposal.loading ||
    !loadingProposal.data ||
    loadingProposalTally.loading ||
    !loadingProposalTally.data ||
    loadingGovParams.loading ||
    !loadingGovParams.data ||
    loadingTotalNativeStakedBalance.loading ||
    !loadingTotalNativeStakedBalance.data ||
    loadingTimestampInfo.loading
  ) {
    return { loading: true }
  }

  const yesVotes = Number(loadingProposalTally.data.yes)
  const noVotes = Number(loadingProposalTally.data.no)
  const abstainVotes = Number(loadingProposalTally.data.abstain)
  const noWithVetoVotes = Number(loadingProposalTally.data.noWithVeto)
  const totalVotingPower = Number(loadingTotalNativeStakedBalance.data)
  const turnoutTotal = yesVotes + noVotes + abstainVotes + noWithVetoVotes
  const turnoutPercent = turnoutTotal
    ? (turnoutTotal / totalVotingPower) * 100
    : 0
  const turnoutNoWithVetoPercent = turnoutTotal
    ? (noWithVetoVotes / turnoutTotal) * 100
    : 0

  const tallyVotes = {
    yesVotes,
    noVotes,
    abstainVotes,
    noWithVetoVotes,
  }

  // x/gov tallies expedited proposals (gov v1 only) against the expedited
  // threshold instead of the normal one.
  const threshold = getGovProposalThreshold(
    loadingGovParams.data,
    loadingProposal.data.version === GovProposalVersion.V1 &&
      loadingProposal.data.proposal.expedited
  )

  const votesInfo: GovProposalVotesInfo = {
    threshold: {
      type: ProcessedTQType.Percent,
      value: threshold * 100,
      display: formatPercentOf100(threshold * 100),
    },
    quorum: {
      type: ProcessedTQType.Percent,
      value: loadingGovParams.data.quorum * 100,
      display: formatPercentOf100(loadingGovParams.data.quorum * 100),
    },
    vetoThreshold: {
      type: ProcessedTQType.Percent,
      value: loadingGovParams.data.vetoThreshold * 100,
      display: formatPercentOf100(loadingGovParams.data.vetoThreshold * 100),
    },
    yesVotes,
    noVotes,
    abstainVotes,
    noWithVetoVotes,
    totalVotingPower,
    turnoutTotal,
    turnoutPercent,
    turnoutYesPercent: turnoutTotal ? (yesVotes / turnoutTotal) * 100 : 0,
    turnoutNoPercent: turnoutTotal ? (noVotes / turnoutTotal) * 100 : 0,
    turnoutAbstainPercent: turnoutTotal
      ? (abstainVotes / turnoutTotal) * 100
      : 0,
    turnoutNoWithVetoPercent,
    totalYesPercent: totalVotingPower ? (yesVotes / totalVotingPower) * 100 : 0,
    totalNoPercent: totalVotingPower ? (noVotes / totalVotingPower) * 100 : 0,
    totalAbstainPercent: totalVotingPower
      ? (abstainVotes / totalVotingPower) * 100
      : 0,
    totalNoWithVetoPercent: totalVotingPower
      ? (noWithVetoVotes / totalVotingPower) * 100
      : 0,
    // Match the x/gov tally: the threshold excludes abstain votes, while the
    // quorum and veto threshold count every vote.
    thresholdReached: isGovThresholdReached(tallyVotes, threshold),
    quorumReached: turnoutPercent >= loadingGovParams.data.quorum * 100,
    vetoReached: isGovVetoReached(
      tallyVotes,
      loadingGovParams.data.vetoThreshold
    ),
  }

  return {
    loading: false,
    updating: loadingProposal.updating,
    data: {
      ...loadingProposal.data,
      timestampInfo: loadingTimestampInfo.data,
      votesInfo,
      walletVoteInfo,
      minDeposit: loadingGovParams.data.minDeposit,
    },
  }
}

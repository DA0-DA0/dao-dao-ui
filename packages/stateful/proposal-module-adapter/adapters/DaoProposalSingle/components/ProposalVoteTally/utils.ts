import { ProcessedTQ, ProcessedTQType } from '@dao-dao/types'
import { Expiration } from '@dao-dao/types/contracts/common'
import { Votes } from '@dao-dao/types/contracts/DaoProposalSingle.v2'

export type GetThresholdCaretPositionOptions = {
  threshold: ProcessedTQ
  /**
   * Whether or not a quorum is configured. With a quorum, the threshold bar
   * shows yes/no as a ratio of the yes and no votes cast. Without one, it shows
   * yes/no as shares of the total voting power.
   */
  hasQuorum: boolean
  totalVotingPower: number
  abstainVotes: number
}

/**
 * Get the threshold caret position (0-100) on the single choice threshold
 * progress bar.
 *
 * Without a quorum (absolute threshold), the bar draws yes and no as shares of
 * the total voting power. The contract excludes abstain votes from the passing
 * threshold's denominator for percentage and majority thresholds (i.e. yes must
 * reach `threshold × (total − abstain)`), so the caret is scaled down by the
 * share of voting power that is not abstaining. An absolute count threshold
 * does not exclude abstain (yes must reach `count`), so its caret is just
 * `count / total`.
 *
 * With a quorum, the bar draws yes and no as a ratio of the yes and no votes
 * cast, which already excludes abstain, so the caret is the raw threshold.
 */
export const getThresholdCaretPosition = ({
  threshold,
  hasQuorum,
  totalVotingPower,
  abstainVotes,
}: GetThresholdCaretPositionOptions): number => {
  const thresholdPercent =
    threshold.type === ProcessedTQType.Majority ? 50 : threshold.value

  let position: number
  if (threshold.type === ProcessedTQType.Absolute) {
    position =
      totalVotingPower > 0 ? (threshold.value / totalVotingPower) * 100 : 100
  } else if (hasQuorum || totalVotingPower <= 0) {
    position = thresholdPercent
  } else {
    const nonAbstainShare =
      Math.max(0, totalVotingPower - Math.max(0, abstainVotes)) /
      totalVotingPower
    position = thresholdPercent * nonAbstainShare
  }

  return Number.isFinite(position) ? Math.min(100, Math.max(0, position)) : 0
}

export type GetEarlyPassYesPercentOptions = {
  threshold: ProcessedTQ
  totalVotingPower: number
  abstainVotes: number
}

/**
 * Get the share of all voting power (0-100) that must vote yes for a proposal
 * with a quorum to pass before voting ends.
 *
 * With a quorum, the contract checks the threshold against the yes and no votes
 * cast once voting ends. Before then, it only passes a proposal early once the
 * outcome is settled: the quorum is met and yes reaches `threshold × (total −
 * abstain)` (or, for majority, more than half of `total − abstain`).
 *
 * Returns undefined when there is no such share: for absolute count thresholds,
 * which do not apply to quorums, when there is no voting power, or when every
 * vote abstains, which always fails.
 */
export const getEarlyPassYesPercent = ({
  threshold,
  totalVotingPower,
  abstainVotes,
}: GetEarlyPassYesPercentOptions): number | undefined => {
  if (threshold.type === ProcessedTQType.Absolute || totalVotingPower <= 0) {
    return
  }

  const nonAbstain = totalVotingPower - Math.max(0, abstainVotes)
  if (nonAbstain <= 0) {
    return
  }

  const thresholdPercent =
    threshold.type === ProcessedTQType.Majority ? 50 : threshold.value
  const position = (thresholdPercent * nonAbstain) / totalVotingPower

  return Number.isFinite(position)
    ? Math.min(100, Math.max(0, position))
    : undefined
}

/**
 * When the contract can pass a proposal before voting ends.
 *
 * - `canPassEarly` is false when it never can: revoting is allowed, or the
 *   minimum voting period lasts until voting ends.
 * - `after` is set while the minimum voting period has not elapsed (or, for a
 *   block height, when the current height is unknown). The proposal cannot
 *   pass before then.
 */
export type EarlyPassWindow =
  | {
      canPassEarly: false
    }
  | {
      canPassEarly: true
      after?:
        | {
            date: Date
          }
        | {
            height: number
          }
    }

export type GetEarlyPassWindowOptions = {
  allowRevoting: boolean
  minVotingPeriod?: Expiration | null
  expiration: Expiration
  currentBlockHeight?: number
  /**
   * Current time in milliseconds. Defaults to now.
   */
  now?: number
}

/**
 * Get when the contract can pass a proposal before voting ends.
 *
 * dao-proposal-single never passes a proposal early when revoting is allowed,
 * and it does not pass one at all until its `min_voting_period` expiration (set
 * when the proposal is created) has been reached. The minimum voting period is
 * never longer than the voting period, but when it is the same length, the
 * proposal cannot pass early.
 */
export const getEarlyPassWindow = ({
  allowRevoting,
  minVotingPeriod,
  expiration,
  currentBlockHeight,
  now = Date.now(),
}: GetEarlyPassWindowOptions): EarlyPassWindow => {
  if (allowRevoting) {
    return { canPassEarly: false }
  }

  if (!minVotingPeriod) {
    return { canPassEarly: true }
  }

  if ('at_time' in minVotingPeriod) {
    const endsAt = Number(minVotingPeriod.at_time) / 1e6
    if ('at_time' in expiration && endsAt >= Number(expiration.at_time) / 1e6) {
      return { canPassEarly: false }
    }

    return now >= endsAt
      ? { canPassEarly: true }
      : { canPassEarly: true, after: { date: new Date(endsAt) } }
  }

  if ('at_height' in minVotingPeriod) {
    const endsAt = minVotingPeriod.at_height
    if ('at_height' in expiration && endsAt >= expiration.at_height) {
      return { canPassEarly: false }
    }

    return currentBlockHeight !== undefined && currentBlockHeight >= endsAt
      ? { canPassEarly: true }
      : { canPassEarly: true, after: { height: endsAt } }
  }

  // A minimum voting period that never ends.
  return { canPassEarly: false }
}

export type ProposalVotes = {
  yes: number
  no: number
  abstain: number
}

/**
 * Get the votes the contract counts before voting ends.
 *
 * Since v2.7.0, dao-proposal-single tracks `individual_votes` beside `votes`.
 * They leave out votes that delegates cast on behalf of delegators who have not
 * voted themselves, since those delegators can still override them. Before
 * voting ends, the contract only counts individual votes to decide whether a
 * proposal passes early. Older versions have no delegation, so every vote is
 * individual.
 */
export const getIndividualVotes = (proposal: {
  votes: Votes
  individual_votes?: Votes | null
}): ProposalVotes => {
  const votes = proposal.individual_votes || proposal.votes
  return {
    yes: Number(votes.yes),
    no: Number(votes.no),
    abstain: Number(votes.abstain),
  }
}

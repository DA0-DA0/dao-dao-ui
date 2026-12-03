import { ProcessedTQ, ProcessedTQType } from '@dao-dao/types'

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

// Chain governance (Cosmos SDK x/gov) tally rules, matching `Tally` in
// x/gov/keeper/tally.go for both v1beta1 (SDK v0.45) and v1 (SDK v0.47+):
//
// - Quorum counts every vote, including abstain: turnout / bonded >= quorum.
// - If every vote is abstain, the proposal fails.
// - Veto is over all votes, including abstain: noWithVeto / turnout >
//   vetoThreshold.
// - Threshold excludes abstain: yes / (turnout - abstain) > threshold.
//
// Expedited proposals (Cosmos SDK v0.50+) use params.expedited_threshold in
// place of params.threshold; everything else is the same.
//
// Both the veto and threshold checks are strictly greater than, so a vote that
// lands exactly on the threshold does not pass, and one exactly on the veto
// threshold is not vetoed.

export type GovTallyVotes = {
  yesVotes: number
  noVotes: number
  abstainVotes: number
  noWithVetoVotes: number
}

/**
 * Whether the yes votes pass the threshold, which excludes abstain votes. The
 * threshold is a fraction from 0 to 1.
 */
export const isGovThresholdReached = (
  { yesVotes, noVotes, noWithVetoVotes }: GovTallyVotes,
  threshold: number
): boolean => {
  const nonAbstain = yesVotes + noVotes + noWithVetoVotes
  // When nobody has voted, or everyone abstained, the proposal fails.
  return nonAbstain > 0 && yesVotes / nonAbstain > threshold
}

/**
 * Whether the no with veto votes pass the veto threshold, which counts every
 * vote including abstain. The veto threshold is a fraction from 0 to 1.
 */
export const isGovVetoReached = (
  { yesVotes, noVotes, abstainVotes, noWithVetoVotes }: GovTallyVotes,
  vetoThreshold: number
): boolean => {
  const turnout = yesVotes + noVotes + abstainVotes + noWithVetoVotes
  return turnout > 0 && noWithVetoVotes / turnout > vetoThreshold
}

/**
 * Where to draw the threshold caret, as a percent from 0 to 100, on a bar whose
 * segments are shares of turnout (all votes, including abstain). Since the
 * threshold excludes abstain, the yes segment must clear threshold x (turnout -
 * abstain) / turnout of the bar. The threshold is a percent from 0 to 100.
 */
export const getGovThresholdCaretPosition = (
  { yesVotes, noVotes, abstainVotes, noWithVetoVotes }: GovTallyVotes,
  thresholdPercent: number
): number => {
  const turnout = yesVotes + noVotes + abstainVotes + noWithVetoVotes
  // With no votes there is nothing to scale, and when everyone abstained the
  // proposal fails no matter what, so keep the raw threshold.
  if (turnout === 0 || abstainVotes >= turnout) {
    return thresholdPercent
  }
  return (thresholdPercent * (turnout - abstainVotes)) / turnout
}

/**
 * Parse the gov v1 `expedited_threshold` param, a decimal string from 0 to 1.
 * Chains before Cosmos SDK v0.50 do not have it and decode it as an empty
 * string, so return undefined when it is missing or not a valid fraction.
 */
export const parseGovExpeditedThreshold = (
  expeditedThreshold: string | undefined
): number | undefined => {
  if (!expeditedThreshold?.trim()) {
    return undefined
  }
  const parsed = Number(expeditedThreshold)
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 1
    ? parsed
    : undefined
}

/**
 * The threshold, from 0 to 1, that x/gov tallies a proposal against: the
 * expedited threshold for expedited proposals, otherwise the normal threshold.
 * Falls back to the normal threshold when the chain has no expedited threshold.
 */
export const getGovProposalThreshold = (
  {
    threshold,
    expeditedThreshold,
  }: { threshold: number; expeditedThreshold?: number },
  expedited: boolean | undefined
): number =>
  expedited && expeditedThreshold !== undefined ? expeditedThreshold : threshold

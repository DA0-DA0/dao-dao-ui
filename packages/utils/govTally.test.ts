import { describe, expect, test } from 'vitest'

import {
  GovTallyVotes,
  getGovThresholdCaretPosition,
  isGovThresholdReached,
  isGovVetoReached,
} from './govTally'

const votes = (
  yesVotes: number,
  noVotes: number,
  abstainVotes: number,
  noWithVetoVotes: number
): GovTallyVotes => ({ yesVotes, noVotes, abstainVotes, noWithVetoVotes })

// Final tally of Cosmos Hub proposal 1017 (threshold 50%), which passed with
// only 30.5% of turnout voting yes because most of the rest abstained.
const cosmosHub1017 = votes(
  41518287651060,
  33132401562192,
  61292977221987,
  279527666229
)

describe('isGovThresholdReached', () => {
  test('matches the passed Cosmos Hub proposal 1017', () => {
    expect(isGovThresholdReached(cosmosHub1017, 0.5)).toBe(true)
  })

  test('excludes abstain from the threshold', () => {
    // 45 / 100 of turnout is yes, but 45 / 70 of non-abstain votes is.
    expect(isGovThresholdReached(votes(45, 20, 30, 5), 0.5)).toBe(true)
  })

  test('fails when yes is not more than the threshold of non-abstain votes', () => {
    expect(isGovThresholdReached(votes(30, 35, 30, 5), 0.5)).toBe(false)
  })

  test('fails on an exact tie with the threshold', () => {
    // The SDK requires yes / (turnout - abstain) to be strictly greater.
    expect(isGovThresholdReached(votes(50, 50, 10, 0), 0.5)).toBe(false)
    expect(isGovThresholdReached(votes(50, 40, 10, 10), 0.5)).toBe(false)
    expect(isGovThresholdReached(votes(51, 49, 10, 0), 0.5)).toBe(true)
  })

  test('fails when nobody voted or everyone abstained', () => {
    expect(isGovThresholdReached(votes(0, 0, 0, 0), 0.5)).toBe(false)
    expect(isGovThresholdReached(votes(0, 0, 100, 0), 0.5)).toBe(false)
  })
})

describe('isGovVetoReached', () => {
  test('counts abstain in the veto denominator', () => {
    // 40 / 100 is above 33.4%, but abstain dilutes 40 / 140 below it.
    expect(isGovVetoReached(votes(30, 30, 0, 40), 0.334)).toBe(true)
    expect(isGovVetoReached(votes(30, 30, 40, 40), 0.334)).toBe(false)
  })

  test('is not reached exactly at the veto threshold', () => {
    expect(isGovVetoReached(votes(25, 25, 25, 25), 0.25)).toBe(false)
    expect(isGovVetoReached(votes(24, 25, 25, 26), 0.25)).toBe(true)
  })

  test('is not reached with no votes', () => {
    expect(isGovVetoReached(votes(0, 0, 0, 0), 0.334)).toBe(false)
  })
})

describe('getGovThresholdCaretPosition', () => {
  test('scales the threshold by the non-abstain share of turnout', () => {
    // 50% of the 70% of turnout that did not abstain.
    expect(getGovThresholdCaretPosition(votes(45, 20, 30, 5), 50)).toBeCloseTo(
      35
    )
  })

  test('puts the caret below the yes share of Cosmos Hub proposal 1017', () => {
    // Yes is 30.5% of turnout, and the caret drops from 50% to about 27.5%.
    expect(getGovThresholdCaretPosition(cosmosHub1017, 50)).toBeCloseTo(27.5, 1)
  })

  test('keeps the raw threshold without abstain votes', () => {
    expect(getGovThresholdCaretPosition(votes(45, 20, 0, 5), 50)).toBe(50)
  })

  test('keeps the raw threshold with no votes or only abstain votes', () => {
    expect(getGovThresholdCaretPosition(votes(0, 0, 0, 0), 50)).toBe(50)
    expect(getGovThresholdCaretPosition(votes(0, 0, 10, 0), 50)).toBe(50)
  })

  test('agrees with isGovThresholdReached for the yes share of turnout', () => {
    const cases = [
      votes(45, 20, 30, 5),
      votes(30, 35, 30, 5),
      votes(51, 49, 10, 0),
      votes(10, 5, 85, 0),
      votes(1, 99, 0, 0),
      votes(60, 0, 40, 0),
      cosmosHub1017,
    ]
    for (const tally of cases) {
      const turnout =
        tally.yesVotes +
        tally.noVotes +
        tally.abstainVotes +
        tally.noWithVetoVotes
      const yesPercent = (tally.yesVotes / turnout) * 100
      expect(yesPercent > getGovThresholdCaretPosition(tally, 50)).toBe(
        isGovThresholdReached(tally, 0.5)
      )
    }
  })
})

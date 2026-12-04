import { describe, expect, test } from 'vitest'

import { ProcessedTQ, ProcessedTQType } from '@dao-dao/types'

import {
  getEarlyPassWindow,
  getEarlyPassYesPercent,
  getIndividualVotes,
  getThresholdCaretPosition,
} from './utils'

const percent = (value: number): ProcessedTQ => ({
  type: ProcessedTQType.Percent,
  value,
  display: `${value}%`,
})
const majority: ProcessedTQ = {
  type: ProcessedTQType.Majority,
  display: 'Majority',
}
const absolute = (value: number): ProcessedTQ => ({
  type: ProcessedTQType.Absolute,
  value,
  display: `${value}`,
})

describe('getThresholdCaretPosition', () => {
  test('excludes abstain for an absolute percentage threshold (proposal A3)', () => {
    // 80% absolute threshold, 100 total power, 30 abstain: yes needs 56.
    expect(
      getThresholdCaretPosition({
        threshold: percent(80),
        hasQuorum: false,
        totalVotingPower: 100,
        abstainVotes: 30,
      })
    ).toBeCloseTo(56)
  })

  test('excludes abstain for a majority threshold without quorum', () => {
    expect(
      getThresholdCaretPosition({
        threshold: majority,
        hasQuorum: false,
        totalVotingPower: 200,
        abstainVotes: 50,
      })
    ).toBeCloseTo(37.5)
  })

  test('uses the raw threshold when there is no abstain', () => {
    expect(
      getThresholdCaretPosition({
        threshold: percent(80),
        hasQuorum: false,
        totalVotingPower: 100,
        abstainVotes: 0,
      })
    ).toBe(80)
    expect(
      getThresholdCaretPosition({
        threshold: majority,
        hasQuorum: false,
        totalVotingPower: 100,
        abstainVotes: 0,
      })
    ).toBe(50)
  })

  test('leaves the quorum caret unchanged', () => {
    expect(
      getThresholdCaretPosition({
        threshold: percent(66),
        hasQuorum: true,
        totalVotingPower: 100,
        abstainVotes: 30,
      })
    ).toBe(66)
    expect(
      getThresholdCaretPosition({
        threshold: majority,
        hasQuorum: true,
        totalVotingPower: 100,
        abstainVotes: 30,
      })
    ).toBe(50)
  })

  test('does not subtract abstain for an absolute count threshold', () => {
    expect(
      getThresholdCaretPosition({
        threshold: absolute(25),
        hasQuorum: false,
        totalVotingPower: 100,
        abstainVotes: 30,
      })
    ).toBe(25)
  })

  test('puts the caret at the start when everyone abstains', () => {
    expect(
      getThresholdCaretPosition({
        threshold: percent(80),
        hasQuorum: false,
        totalVotingPower: 100,
        abstainVotes: 100,
      })
    ).toBe(0)
  })

  test('handles zero total voting power without NaN or Infinity', () => {
    for (const threshold of [percent(80), majority, absolute(5)]) {
      for (const hasQuorum of [false, true]) {
        const position = getThresholdCaretPosition({
          threshold,
          hasQuorum,
          totalVotingPower: 0,
          abstainVotes: 0,
        })
        expect(Number.isFinite(position)).toBe(true)
        expect(position).toBeGreaterThanOrEqual(0)
        expect(position).toBeLessThanOrEqual(100)
      }
    }
  })

  test('clamps an absolute count above total power to the end', () => {
    expect(
      getThresholdCaretPosition({
        threshold: absolute(150),
        hasQuorum: false,
        totalVotingPower: 100,
        abstainVotes: 0,
      })
    ).toBe(100)
  })

  // The yes segment is drawn as yes / total. It must clear the caret exactly
  // when the contract (and thresholdReached) considers the threshold reached.
  test('agrees with the contract for every yes/no/abstain combination', () => {
    const total = 40
    for (const threshold of [percent(80), percent(50), percent(33), majority]) {
      for (let yes = 0; yes <= total; yes++) {
        for (let no = 0; yes + no <= total; no++) {
          for (let abstain = 0; yes + no + abstain <= total; abstain++) {
            const caret = getThresholdCaretPosition({
              threshold,
              hasQuorum: false,
              totalVotingPower: total,
              abstainVotes: abstain,
            })
            const yesPercent = (yes / total) * 100
            // Compare in integer space to avoid float noise at equality.
            const yesScaled = Math.round(yesPercent * 1e6)
            const caretScaled = Math.round(caret * 1e6)

            const contractPasses =
              yes > 0 &&
              (threshold.type === ProcessedTQType.Majority
                ? yes * 2 > total - abstain
                : yes * 100 >=
                  (total - abstain) * (threshold as { value: number }).value)
            const barPasses =
              yes > 0 &&
              (threshold.type === ProcessedTQType.Majority
                ? yesScaled > caretScaled
                : yesScaled >= caretScaled)

            expect(barPasses).toBe(contractPasses)
          }
        }
      }
    }
  })
})

describe('getEarlyPassYesPercent', () => {
  test('excludes abstain from total voting power', () => {
    // 50% threshold, 100 total power, 20 abstain: yes needs 40 to pass early.
    expect(
      getEarlyPassYesPercent({
        threshold: percent(50),
        totalVotingPower: 100,
        abstainVotes: 20,
      })
    ).toBeCloseTo(40)
  })

  test('uses 50% for a majority threshold', () => {
    expect(
      getEarlyPassYesPercent({
        threshold: majority,
        totalVotingPower: 200,
        abstainVotes: 0,
      })
    ).toBe(50)
  })

  test('is undefined when it cannot pass early', () => {
    // Absolute counts do not apply to quorum thresholds.
    expect(
      getEarlyPassYesPercent({
        threshold: absolute(10),
        totalVotingPower: 100,
        abstainVotes: 0,
      })
    ).toBeUndefined()
    // No voting power.
    expect(
      getEarlyPassYesPercent({
        threshold: percent(50),
        totalVotingPower: 0,
        abstainVotes: 0,
      })
    ).toBeUndefined()
    // Everyone abstained, which always fails.
    expect(
      getEarlyPassYesPercent({
        threshold: percent(50),
        totalVotingPower: 100,
        abstainVotes: 100,
      })
    ).toBeUndefined()
  })

  // dao-proposal-single ThresholdQuorum before expiration: passes when quorum
  // is met and yes >= threshold x (total power - abstain), or, for majority,
  // yes x 2 > total power - abstain. Yes as a share of total voting power must
  // reach the returned percent exactly when the threshold part holds.
  test('agrees with the contract early pass rule for every combination', () => {
    const total = 40
    for (const threshold of [percent(80), percent(50), percent(33), majority]) {
      for (let abstain = 0; abstain < total; abstain++) {
        const earlyPass = getEarlyPassYesPercent({
          threshold,
          totalVotingPower: total,
          abstainVotes: abstain,
        })
        expect(earlyPass).toBeDefined()
        for (let yes = 0; yes + abstain <= total; yes++) {
          const yesScaled = Math.round((yes / total) * 100 * 1e6)
          const earlyPassScaled = Math.round(earlyPass! * 1e6)

          const contractPasses =
            yes > 0 &&
            (threshold.type === ProcessedTQType.Majority
              ? yes * 2 > total - abstain
              : yes * 100 >=
                (total - abstain) * (threshold as { value: number }).value)
          const hintPasses =
            yes > 0 &&
            (threshold.type === ProcessedTQType.Majority
              ? yesScaled > earlyPassScaled
              : yesScaled >= earlyPassScaled)

          expect(hintPasses).toBe(contractPasses)
        }
      }
    }
  })
})

describe('getEarlyPassWindow', () => {
  // An expiration at a time in milliseconds after the epoch.
  const atTime = (ms: number) => ({
    at_time: (BigInt(ms) * 1000000n).toString(),
  })
  const expiration = atTime(10_000)

  test('cannot pass early with revoting', () => {
    expect(
      getEarlyPassWindow({
        allowRevoting: true,
        expiration,
        now: 0,
      })
    ).toEqual({ canPassEarly: false })
  })

  test('can pass early without a minimum voting period', () => {
    for (const minVotingPeriod of [undefined, null]) {
      expect(
        getEarlyPassWindow({
          allowRevoting: false,
          minVotingPeriod,
          expiration,
          now: 0,
        })
      ).toEqual({ canPassEarly: true })
    }
  })

  test('waits for a minimum voting period in time to end', () => {
    // Within the minimum voting period.
    expect(
      getEarlyPassWindow({
        allowRevoting: false,
        minVotingPeriod: atTime(5_000),
        expiration,
        now: 4_999,
      })
    ).toEqual({ canPassEarly: true, after: { date: new Date(5_000) } })
    // Once it ends. The contract treats an expiration as reached at its time.
    for (const now of [5_000, 6_000]) {
      expect(
        getEarlyPassWindow({
          allowRevoting: false,
          minVotingPeriod: atTime(5_000),
          expiration,
          now,
        })
      ).toEqual({ canPassEarly: true })
    }
  })

  test('waits for a minimum voting period in blocks to end', () => {
    const minVotingPeriod = { at_height: 150 }
    const heightExpiration = { at_height: 200 }
    // Within the minimum voting period.
    expect(
      getEarlyPassWindow({
        allowRevoting: false,
        minVotingPeriod,
        expiration: heightExpiration,
        currentBlockHeight: 149,
      })
    ).toEqual({ canPassEarly: true, after: { height: 150 } })
    // Unknown block height still names the block it ends at.
    expect(
      getEarlyPassWindow({
        allowRevoting: false,
        minVotingPeriod,
        expiration: heightExpiration,
      })
    ).toEqual({ canPassEarly: true, after: { height: 150 } })
    // Once it ends.
    for (const currentBlockHeight of [150, 151]) {
      expect(
        getEarlyPassWindow({
          allowRevoting: false,
          minVotingPeriod,
          expiration: heightExpiration,
          currentBlockHeight,
        })
      ).toEqual({ canPassEarly: true })
    }
  })

  test('cannot pass early when the minimum voting period lasts all vote', () => {
    expect(
      getEarlyPassWindow({
        allowRevoting: false,
        minVotingPeriod: atTime(10_000),
        expiration,
        now: 0,
      })
    ).toEqual({ canPassEarly: false })
    expect(
      getEarlyPassWindow({
        allowRevoting: false,
        minVotingPeriod: { at_height: 200 },
        expiration: { at_height: 200 },
        currentBlockHeight: 100,
      })
    ).toEqual({ canPassEarly: false })
    expect(
      getEarlyPassWindow({
        allowRevoting: false,
        minVotingPeriod: { never: {} },
        expiration,
        now: 0,
      })
    ).toEqual({ canPassEarly: false })
  })
})

describe('getIndividualVotes', () => {
  test('uses individual votes, which leave out delegated votes', () => {
    expect(
      getIndividualVotes({
        votes: { yes: '700', no: '100', abstain: '50' },
        individual_votes: { yes: '400', no: '100', abstain: '20' },
      })
    ).toEqual({ yes: 400, no: 100, abstain: 20 })
  })

  test('falls back to all votes on versions without individual votes', () => {
    expect(
      getIndividualVotes({
        votes: { yes: '700', no: '100', abstain: '50' },
      })
    ).toEqual({ yes: 700, no: 100, abstain: 50 })
  })

  // With delegated abstain votes, the contract only excludes individual abstain
  // votes from total power before voting ends, so yes needs more.
  test('drives the early pass share from individual abstain votes', () => {
    const individualVotes = getIndividualVotes({
      votes: { yes: '0', no: '0', abstain: '40' },
      individual_votes: { yes: '0', no: '0', abstain: '10' },
    })
    expect(
      getEarlyPassYesPercent({
        threshold: percent(50),
        totalVotingPower: 100,
        abstainVotes: individualVotes.abstain,
      })
    ).toBeCloseTo(45)
  })
})

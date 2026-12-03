import { describe, expect, test } from 'vitest'

import { ProcessedTQ, ProcessedTQType } from '@dao-dao/types'

import { getThresholdCaretPosition } from './utils'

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

import { describe, expect, test } from 'vitest'

import { ChainId } from '@dao-dao/types'

import { getRpcForChainId, getRpcsForChainId } from '../chain'
import { CHAIN_ENDPOINTS, RPC_FALLBACK_ENDPOINTS } from '../constants'

describe('getRpcsForChainId', () => {
  test('Juno uses the preferred RPC, the free fallbacks, then cosmos.directory', () => {
    expect(getRpcsForChainId(ChainId.JunoMainnet).slice(0, 4)).toEqual([
      'https://juno-rpc.polkachu.com',
      'https://juno-rpc.publicnode.com',
      'https://juno-rpc.stakeandrelax.net',
      'https://rpc.cosmos.directory/juno',
    ])
  })

  test.each(Object.keys(RPC_FALLBACK_ENDPOINTS))(
    '%s starts with its preferred RPC and has no duplicates or http URLs',
    (chainId) => {
      const rpcs = getRpcsForChainId(chainId)
      expect(rpcs[0]).toBe(
        CHAIN_ENDPOINTS[chainId as keyof typeof CHAIN_ENDPOINTS]?.rpc
      )
      expect(rpcs.slice(1)).toEqual(
        expect.arrayContaining(
          RPC_FALLBACK_ENDPOINTS[
            chainId as keyof typeof RPC_FALLBACK_ENDPOINTS
          ]!
        )
      )
      expect(new Set(rpcs).size).toBe(rpcs.length)
      expect(rpcs.length).toBeLessThanOrEqual(6)
      expect(rpcs.every((rpc) => rpc.startsWith('https://'))).toBe(true)
      expect(rpcs.every((rpc) => !rpc.endsWith('/'))).toBe(true)
    }
  )

  test('a chain without a preferred RPC starts with cosmos.directory', () => {
    expect(getRpcsForChainId(ChainId.StargazeMainnet)[0]).toBe(
      'https://rpc.cosmos.directory/stargaze'
    )
  })

  test('an unknown chain throws', () => {
    expect(() => getRpcsForChainId('not-a-chain')).toThrow(
      'Unknown chain ID "not-a-chain"'
    )
  })
})

describe('getRpcForChainId', () => {
  test('is unchanged: the preferred RPC for three offsets, then cosmos.directory', () => {
    expect(getRpcForChainId(ChainId.JunoMainnet)).toBe(
      'https://juno-rpc.polkachu.com'
    )
    expect(getRpcForChainId(ChainId.JunoMainnet, 2)).toBe(
      'https://juno-rpc.polkachu.com'
    )
    expect(getRpcForChainId(ChainId.JunoMainnet, 3)).toBe(
      'https://rpc.cosmos.directory/juno'
    )
  })
})

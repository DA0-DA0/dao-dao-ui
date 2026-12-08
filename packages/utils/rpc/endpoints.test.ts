import { afterEach, describe, expect, test, vi } from 'vitest'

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

describe('NEXT_PUBLIC_CHAIN_ENDPOINTS overrides', () => {
  const loadWithOverrides = async (value: string) => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ENDPOINTS', value)
    return await import('../chain')
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  test('an override replaces the preferred RPC and REST endpoints', async () => {
    const { getRpcForChainId, getRpcsForChainId, getLcdForChainId } =
      await loadWithOverrides(
        JSON.stringify({
          [ChainId.CosmosHubMainnet]: {
            rpc: 'https://rpc.hub.example.org/',
            rest: 'https://rest.hub.example.org',
          },
        })
      )

    // Tried three times, then the existing fallbacks.
    for (const offset of [0, 1, 2]) {
      expect(getRpcForChainId(ChainId.CosmosHubMainnet, offset)).toBe(
        'https://rpc.hub.example.org'
      )
    }
    expect(getRpcForChainId(ChainId.CosmosHubMainnet, 3)).toBe(
      'https://rpc.cosmos.directory/cosmoshub'
    )

    const rpcs = getRpcsForChainId(ChainId.CosmosHubMainnet)
    expect(rpcs[0]).toBe('https://rpc.hub.example.org')
    expect(rpcs).toContain('https://cosmos-rpc.publicnode.com')
    expect(rpcs).toContain('https://rpc.cosmos.directory/cosmoshub')
    // The default preferred RPC is replaced, not kept as a fallback.
    expect(rpcs).not.toContain('https://cosmos-rpc.polkachu.com')
    expect(rpcs.length).toBeLessThanOrEqual(6)

    expect(getLcdForChainId(ChainId.CosmosHubMainnet)).toBe(
      'https://rest.hub.example.org'
    )
    expect(getLcdForChainId(ChainId.CosmosHubMainnet, 3)).toBe(
      'https://rest.cosmos.directory/cosmoshub'
    )

    // Other chains are unchanged.
    expect(getRpcForChainId(ChainId.JunoMainnet)).toBe(
      'https://juno-rpc.polkachu.com'
    )
  })

  test('an override with only rpc keeps the default REST endpoint', async () => {
    const { getRpcForChainId, getLcdForChainId } = await loadWithOverrides(
      JSON.stringify({
        [ChainId.CosmosHubMainnet]: { rpc: 'https://rpc.hub.example.org' },
      })
    )
    expect(getRpcForChainId(ChainId.CosmosHubMainnet)).toBe(
      'https://rpc.hub.example.org'
    )
    expect(getLcdForChainId(ChainId.CosmosHubMainnet)).toBe(
      'https://cosmos-api.polkachu.com'
    )
  })

  test('an override can add a preferred endpoint for a chain without one', async () => {
    const { getRpcForChainId, getRpcsForChainId } = await loadWithOverrides(
      JSON.stringify({
        [ChainId.StargazeMainnet]: { rpc: 'https://rpc.stars.example.org' },
      })
    )
    expect(getRpcForChainId(ChainId.StargazeMainnet)).toBe(
      'https://rpc.stars.example.org'
    )
    expect(getRpcsForChainId(ChainId.StargazeMainnet)[1]).toBe(
      'https://rpc.cosmos.directory/stargaze'
    )
  })

  test('an unknown chain ID fails at load', async () => {
    await expect(
      loadWithOverrides(
        JSON.stringify({ 'not-a-chain-1': { rpc: 'https://rpc.example.org' } })
      )
    ).rejects.toThrow(
      'Invalid NEXT_PUBLIC_CHAIN_ENDPOINTS: unknown chain IDs: not-a-chain-1.'
    )
  })

  test('bad JSON fails at load', async () => {
    await expect(loadWithOverrides('{"cosmoshub-4":')).rejects.toThrow(
      'Invalid NEXT_PUBLIC_CHAIN_ENDPOINTS'
    )
  })
})

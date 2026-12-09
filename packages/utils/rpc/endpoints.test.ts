import { afterEach, describe, expect, test, vi } from 'vitest'

import { ChainId } from '@dao-dao/types'

import { getRpcForChainId, getRpcsForChainId } from '../chain'
import { CHAIN_ENDPOINTS, RPC_FALLBACK_ENDPOINTS } from '../constants'
import { ResilientRpcClient } from './ResilientRpcClient'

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
        expect.arrayContaining(RPC_FALLBACK_ENDPOINTS[chainId]!)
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
  test('walks the same ordered list as getRpcsForChainId', () => {
    expect(
      [0, 1, 2, 3].map((offset) =>
        getRpcForChainId(ChainId.JunoMainnet, offset)
      )
    ).toEqual([
      'https://juno-rpc.polkachu.com',
      'https://juno-rpc.publicnode.com',
      'https://juno-rpc.stakeandrelax.net',
      'https://rpc.cosmos.directory/juno',
    ])
    expect(getRpcForChainId(ChainId.JunoMainnet)).toBe(
      'https://juno-rpc.polkachu.com'
    )
  })

  test('an offset past the end wraps around', () => {
    const rpcs = getRpcsForChainId(ChainId.JunoMainnet)
    expect(getRpcForChainId(ChainId.JunoMainnet, rpcs.length)).toBe(rpcs[0])
    expect(getRpcForChainId(ChainId.JunoMainnet, rpcs.length + 1)).toBe(rpcs[1])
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

    // The override first, then the existing fallbacks.
    expect(
      [0, 1, 2].map((offset) =>
        getRpcForChainId(ChainId.CosmosHubMainnet, offset)
      )
    ).toEqual([
      'https://rpc.hub.example.org',
      'https://cosmos-rpc.publicnode.com',
      'https://rpc.cosmos.directory/cosmoshub',
    ])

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

describe('NEXT_PUBLIC_CHAIN_ENDPOINTS rpcFallbacks', () => {
  const HUB = ChainId.CosmosHubMainnet
  const load = async (overrides: Record<string, unknown>) => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ENDPOINTS', JSON.stringify(overrides))
    return {
      ...(await import('../chain')),
      ...(await import('../constants')),
    }
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  test('the operator fallbacks follow the preferred RPC in order and replace the built-in ones', async () => {
    const { getRpcsForChainId } = await load({
      [HUB]: {
        rpc: 'https://rpc.example.org',
        rpcFallbacks: ['https://rpc2.example.org', 'https://rpc3.example.org'],
      },
    })
    const rpcs = getRpcsForChainId(HUB)
    expect(rpcs.slice(0, 4)).toEqual([
      'https://rpc.example.org',
      'https://rpc2.example.org',
      'https://rpc3.example.org',
      'https://rpc.cosmos.directory/cosmoshub',
    ])
    expect(rpcs).not.toContain('https://cosmos-rpc.publicnode.com')
    expect(rpcs.length).toBeLessThanOrEqual(6)

    // Other chains are unchanged.
    expect(getRpcsForChainId(ChainId.JunoMainnet).slice(0, 4)).toEqual([
      'https://juno-rpc.polkachu.com',
      'https://juno-rpc.publicnode.com',
      'https://juno-rpc.stakeandrelax.net',
      'https://rpc.cosmos.directory/juno',
    ])
  })

  test('only rpcFallbacks keeps the built-in preferred RPC and leaves CHAIN_ENDPOINTS alone', async () => {
    const { getRpcsForChainId, getRpcForChainId, CHAIN_ENDPOINTS } = await load(
      {
        [HUB]: { rpcFallbacks: ['https://rpc2.example.org'] },
      }
    )
    expect(getRpcsForChainId(HUB).slice(0, 3)).toEqual([
      'https://cosmos-rpc.polkachu.com',
      'https://rpc2.example.org',
      'https://rpc.cosmos.directory/cosmoshub',
    ])
    // Clients that take one URL walk the same list.
    expect([0, 1, 2].map((offset) => getRpcForChainId(HUB, offset))).toEqual([
      'https://cosmos-rpc.polkachu.com',
      'https://rpc2.example.org',
      'https://rpc.cosmos.directory/cosmoshub',
    ])
    expect(CHAIN_ENDPOINTS[HUB]).toEqual({
      rpc: 'https://cosmos-rpc.polkachu.com',
      rest: 'https://cosmos-api.polkachu.com',
    })
  })

  test('an empty list drops the built-in free fallbacks', async () => {
    const { getRpcsForChainId } = await load({ [HUB]: { rpcFallbacks: [] } })
    expect(getRpcsForChainId(HUB).slice(0, 2)).toEqual([
      'https://cosmos-rpc.polkachu.com',
      'https://rpc.cosmos.directory/cosmoshub',
    ])
  })

  test('five fallbacks fill the list with no public endpoint', async () => {
    const five = [1, 2, 3, 4, 5].map((i) => `https://rpc${i}.example.org`)
    const { getRpcsForChainId } = await load({
      [HUB]: { rpc: 'https://rpc.example.org', rpcFallbacks: five },
    })
    expect(getRpcsForChainId(HUB)).toEqual(['https://rpc.example.org', ...five])
  })

  test('a chain without a preferred RPC starts with the fallbacks', async () => {
    const { getRpcsForChainId } = await load({
      [ChainId.StargazeMainnet]: {
        rpcFallbacks: ['https://rpc.stars.example.org'],
      },
    })
    expect(getRpcsForChainId(ChainId.StargazeMainnet).slice(0, 2)).toEqual([
      'https://rpc.stars.example.org',
      'https://rpc.cosmos.directory/stargaze',
    ])
  })

  test('an unknown chain ID fails at load', async () => {
    await expect(
      load({ 'not-a-chain-1': { rpcFallbacks: ['https://rpc.example.org'] } })
    ).rejects.toThrow(
      'Invalid NEXT_PUBLIC_CHAIN_ENDPOINTS: unknown chain IDs: not-a-chain-1.'
    )
  })

  test('with operator rpc and rpcFallbacks, getRpcForChainId follows their order', async () => {
    const { getRpcForChainId } = await load({
      [HUB]: {
        rpc: 'https://rpc.example.org',
        rpcFallbacks: ['https://rpc2.example.org', 'https://rpc3.example.org'],
      },
    })
    expect([0, 1, 2, 3].map((offset) => getRpcForChainId(HUB, offset))).toEqual(
      [
        'https://rpc.example.org',
        'https://rpc2.example.org',
        'https://rpc3.example.org',
        'https://rpc.cosmos.directory/cosmoshub',
      ]
    )
  })

  test('the transport tries the preferred RPC, then each fallback in order', async () => {
    const { getRpcsForChainId } = await load({
      [HUB]: {
        rpc: 'https://rpc.example.org',
        rpcFallbacks: ['https://rpc2.example.org', 'https://rpc3.example.org'],
      },
    })
    const urls: string[] = []
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      urls.push(url)
      if (url !== 'https://rpc3.example.org') {
        return new Response('', { status: 503 })
      }
      const body = JSON.parse(init.body as string) as { id: number }[]
      return new Response(
        JSON.stringify(
          body.map(({ id }) => ({ jsonrpc: '2.0', id, result: { ok: true } }))
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    })
    const client = new ResilientRpcClient(getRpcsForChainId(HUB), {
      fetch: fetch as unknown as typeof globalThis.fetch,
      dispatchIntervalMs: 1,
      // Failed endpoints cool down for longer than the test runs, so each
      // attempt moves to the next endpoint in list order.
      baseBackoffMs: 60_000,
      maxBackoffMs: 60_000,
      random: () => 0,
    })

    await expect(
      client.execute({
        jsonrpc: '2.0',
        id: 1,
        method: 'status',
        params: {},
      })
    ).resolves.toMatchObject({ id: 1, result: { ok: true } })
    expect(urls).toEqual([
      'https://rpc.example.org',
      'https://rpc2.example.org',
      'https://rpc3.example.org',
    ])
  })
})

describe('NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS=none', () => {
  const HUB = ChainId.CosmosHubMainnet
  const NO_ENDPOINT_RPC =
    'No RPC endpoint is configured for chain "stargaze-1". Add one to NEXT_PUBLIC_CHAIN_ENDPOINTS or unset NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS.'

  const load = async (
    switchValue: string,
    overrides: Record<string, unknown> = {}
  ) => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS', switchValue)
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ENDPOINTS', JSON.stringify(overrides))
    return await import('../chain')
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  test('unset keeps cosmos.directory and the chain registry', async () => {
    const { getRpcsForChainId, getLcdForChainId } = await load('')
    const rpcs = getRpcsForChainId(ChainId.JunoMainnet)
    expect(rpcs.slice(0, 4)).toEqual([
      'https://juno-rpc.polkachu.com',
      'https://juno-rpc.publicnode.com',
      'https://juno-rpc.stakeandrelax.net',
      'https://rpc.cosmos.directory/juno',
    ])
    expect(getRpcsForChainId(ChainId.StargazeMainnet)[0]).toBe(
      'https://rpc.cosmos.directory/stargaze'
    )
    expect(getLcdForChainId(ChainId.StargazeMainnet)).toBe(
      'https://rest.cosmos.directory/stargaze'
    )
  })

  test('Juno keeps only its preferred RPC and built-in fallbacks', async () => {
    const { getRpcsForChainId } = await load('none')
    expect(getRpcsForChainId(ChainId.JunoMainnet)).toEqual([
      'https://juno-rpc.polkachu.com',
      'https://juno-rpc.publicnode.com',
      'https://juno-rpc.stakeandrelax.net',
    ])
  })

  test('the value is case-insensitive', async () => {
    const { getRpcsForChainId } = await load('NONE')
    expect(getRpcsForChainId(ChainId.JunoMainnet)).toHaveLength(3)
  })

  test('operator rpc with an empty fallback list is the only endpoint', async () => {
    const { getRpcsForChainId, getRpcForChainId } = await load('none', {
      [HUB]: { rpc: 'https://rpc.example.org', rpcFallbacks: [] },
    })
    expect(getRpcsForChainId(HUB)).toEqual(['https://rpc.example.org'])
    expect(getRpcForChainId(HUB, 3)).toBe('https://rpc.example.org')
  })

  test('operator fallbacks alone serve a chain without a built-in RPC', async () => {
    const { getRpcsForChainId } = await load('none', {
      [ChainId.StargazeMainnet]: {
        rpcFallbacks: ['https://rpc.stars.example.org'],
      },
    })
    expect(getRpcsForChainId(ChainId.StargazeMainnet)).toEqual([
      'https://rpc.stars.example.org',
    ])
  })

  test('no supported chain gets a cosmos.directory or chain registry RPC', async () => {
    const { getRpcsForChainId } = await load('none')
    const { CHAIN_ENDPOINTS, RPC_FALLBACK_ENDPOINTS, chains } = await import(
      '../constants'
    )
    const chainIds = Object.keys(CHAIN_ENDPOINTS).filter((chainId) =>
      chains.some((chain) => chain.chainId === chainId)
    )
    expect(chainIds).toContain(ChainId.JunoMainnet)
    for (const chainId of chainIds) {
      const rpcs = getRpcsForChainId(chainId)
      const allowed = [
        CHAIN_ENDPOINTS[chainId]?.rpc,
        ...(RPC_FALLBACK_ENDPOINTS[chainId] ?? []),
      ].map((rpc) => rpc?.replace(/\/+$/, ''))
      expect(rpcs.every((rpc) => allowed.includes(rpc))).toBe(true)
      expect(rpcs.some((rpc) => rpc.includes('cosmos.directory'))).toBe(false)
    }
  })

  test('a chain with no configured RPC throws', async () => {
    const { getRpcsForChainId, getRpcForChainId } = await load('none')
    expect(() => getRpcsForChainId(ChainId.StargazeMainnet)).toThrow(
      NO_ENDPOINT_RPC
    )
    expect(() => getRpcForChainId(ChainId.StargazeMainnet)).toThrow(
      NO_ENDPOINT_RPC
    )
  })

  test('REST uses only the configured endpoint', async () => {
    const { getLcdForChainId } = await load('none')
    expect(getLcdForChainId(HUB)).toBe('https://cosmos-api.polkachu.com')
    // No cosmos.directory fallback at any offset.
    expect(getLcdForChainId(HUB, 3)).toBe('https://cosmos-api.polkachu.com')
    expect(() => getLcdForChainId(ChainId.StargazeMainnet)).toThrow(
      'No REST endpoint is configured for chain "stargaze-1".'
    )
  })

  test('any other value fails at load', async () => {
    await expect(load('false')).rejects.toThrow(
      'Invalid NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS'
    )
  })
})

import { afterEach, describe, expect, test, vi } from 'vitest'

import { ChainId } from '@dao-dao/types'

// Supported chains are empty when NODE_ENV is 'test' (see TEST_ENV), and the
// build check below is skipped then, so load the chain config with a non-test
// environment.
const loadConstants = async (env: Record<string, string> = {}) => {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('NEXT_PUBLIC_MAINNET', 'true')
  vi.stubEnv('NEXT_PUBLIC_SUPPORTED_CHAIN_IDS', '')
  vi.stubEnv('NEXT_PUBLIC_CHAIN_ENDPOINTS', '')
  vi.stubEnv('NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS', '')
  vi.stubEnv('NEXT_PUBLIC_INDEXER_URL', '')
  vi.stubEnv('NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS', '')
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value)
  }
  return await import('./constants')
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('build check with NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS=none', () => {
  test('with no allowlist the module loads', async () => {
    await expect(
      loadConstants({ NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS: 'none' })
    ).resolves.toBeDefined()
  })

  test('an allowed chain without a configured RPC fails the build', async () => {
    const load = loadConstants({
      NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS: 'none',
      NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: `${ChainId.JunoMainnet},${ChainId.StargazeMainnet}`,
    })
    await expect(load).rejects.toThrow(
      'Invalid NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS: these served chains have no configured RPC: stargaze-1.'
    )
  })

  test('an rpc entry for that chain lets the build pass', async () => {
    await expect(
      loadConstants({
        NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS: 'none',
        NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: `${ChainId.JunoMainnet},${ChainId.StargazeMainnet}`,
        NEXT_PUBLIC_CHAIN_ENDPOINTS: JSON.stringify({
          [ChainId.StargazeMainnet]: { rpc: 'https://rpc.stars.example.org' },
        }),
      })
    ).resolves.toBeDefined()
  })

  test('leaving the chain out of the allowlist lets the build pass', async () => {
    await expect(
      loadConstants({
        NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS: 'none',
        NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: ChainId.JunoMainnet,
      })
    ).resolves.toBeDefined()
  })

  test('without the switch the same allowlist loads', async () => {
    await expect(
      loadConstants({
        NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: `${ChainId.JunoMainnet},${ChainId.StargazeMainnet}`,
      })
    ).resolves.toBeDefined()
  })

  test('a chain ID in no registry still gets the unknown chain error', async () => {
    await expect(
      loadConstants({
        NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS: 'none',
        NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: `${ChainId.JunoMainnet},not-a-chain-1`,
      })
    ).rejects.toThrow(
      'Invalid NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: unknown chain IDs: not-a-chain-1.'
    )
  })
})

describe('CONFIGURED_CHAINS', () => {
  test('by default includes chains reached only through the chain registry', async () => {
    const { CONFIGURED_CHAINS, CHAIN_ENDPOINTS } = await loadConstants()
    expect(CHAIN_ENDPOINTS[ChainId.StargazeMainnet]).toBeUndefined()
    expect(CONFIGURED_CHAINS.map((c) => c.chainId)).toContain(
      ChainId.StargazeMainnet
    )
  })

  test('with the switch only includes chains with a configured RPC', async () => {
    const { CONFIGURED_CHAINS, CHAIN_ENDPOINTS, RPC_FALLBACK_ENDPOINTS } =
      await loadConstants({
        NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS: 'none',
        NEXT_PUBLIC_CHAIN_ENDPOINTS: JSON.stringify({
          [ChainId.StargazeMainnet]: {
            rpcFallbacks: ['https://rpc.stars.example.org'],
          },
        }),
      })
    const chainIds = CONFIGURED_CHAINS.map((c) => c.chainId)
    expect(chainIds).toContain(ChainId.StargazeMainnet)
    expect(chainIds).toContain(ChainId.JunoMainnet)
    expect(
      chainIds.every(
        (chainId) =>
          !!CHAIN_ENDPOINTS[chainId]?.rpc ||
          !!RPC_FALLBACK_ENDPOINTS[chainId]?.length
      )
    ).toBe(true)
  })
})

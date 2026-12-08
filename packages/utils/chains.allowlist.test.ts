import { afterEach, describe, expect, test, vi } from 'vitest'

import { ChainId, SupportedChainIndexerMode } from '@dao-dao/types'

// Supported chains are empty when NODE_ENV is 'test' (see TEST_ENV), so load
// the chain helpers with a non-test environment to assert on the real config.
const loadChain = async (env: Record<string, string> = {}) => {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('NEXT_PUBLIC_MAINNET', 'true')
  vi.stubEnv('NEXT_PUBLIC_SUPPORTED_CHAIN_IDS', '')
  vi.stubEnv('NEXT_PUBLIC_INDEXER_URL', '')
  vi.stubEnv('NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS', '')
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value)
  }
  return await import('./chain')
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

// A Juno mainnet DAO address.
const JUNO_ADDRESS =
  'juno10h0hc64jv006rr8qy0zhlu4jsxct8qwa0vtaleayh0ujz0zynf2s2r7v8q'
// The Cosmos Hub mainnet DAO DAO factory.
const COSMOS_ADDRESS =
  'cosmos19jjaejvhfyqzjlgc6l2xa7w3gwwtvx4qvgad2gkw5dynxx2lmpxq9s5g3y'

describe('with no allowlist (default)', () => {
  test('every chain is enabled and Juno is the default', async () => {
    const chain = await loadChain()
    const { SUPPORTED_CHAINS, CONFIGURED_CHAINS, ENABLED_CHAIN_IDS } =
      await import('./constants')

    expect(ENABLED_CHAIN_IDS).toBeUndefined()
    expect(chain.getSupportedChains().map((c) => c.chainId)).toEqual(
      SUPPORTED_CHAINS.filter((c) => c.mainnet).map((c) => c.chainId)
    )
    expect(chain.getConfiguredChains().map((c) => c.chainId)).toEqual(
      CONFIGURED_CHAINS.filter((c) => c.mainnet).map((c) => c.chainId)
    )
    expect(chain.isChainEnabled(ChainId.OsmosisMainnet)).toBe(true)
    expect(chain.getDefaultChainId()).toBe(ChainId.JunoMainnet)
    expect(chain.getChainIdsForAddress(JUNO_ADDRESS)).toEqual([
      ChainId.JunoMainnet,
    ])
    expect(chain.getConfiguredGovChainByName('osmosis')?.chainId).toBe(
      ChainId.OsmosisMainnet
    )
  })

  test('the testnet default is Juno testnet', async () => {
    const chain = await loadChain({ NEXT_PUBLIC_MAINNET: 'false' })
    expect(chain.getDefaultChainId()).toBe(ChainId.JunoTestnet)
  })
})

describe('with NEXT_PUBLIC_SUPPORTED_CHAIN_IDS=cosmoshub-4', () => {
  const load = () =>
    loadChain({ NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: ChainId.CosmosHubMainnet })

  test('enumeration only returns the Cosmos Hub', async () => {
    const chain = await load()

    expect(chain.getSupportedChains().map((c) => c.chainId)).toEqual([
      ChainId.CosmosHubMainnet,
    ])
    expect(chain.getConfiguredChains().map((c) => c.chainId)).toEqual([
      ChainId.CosmosHubMainnet,
    ])
    expect(
      chain.getSupportedChains({
        indexer: [SupportedChainIndexerMode.Tx, SupportedChainIndexerMode.All],
      })
    ).toEqual([])
    expect(chain.isChainEnabled(ChainId.CosmosHubMainnet)).toBe(true)
    expect(chain.isChainEnabled(ChainId.OsmosisMainnet)).toBe(false)
    expect(chain.getDefaultChainId()).toBe(ChainId.CosmosHubMainnet)
  })

  test('includeDisabled returns the full lists', async () => {
    const chain = await load()
    const all = chain.getSupportedChains({ includeDisabled: true })
    expect(all.length).toBeGreaterThan(1)
    expect(all.map((c) => c.chainId)).toContain(ChainId.OsmosisMainnet)
    expect(
      chain.getConfiguredChains({ includeDisabled: true }).map((c) => c.chainId)
    ).toContain('akashnet-2')
  })

  test('lookups by chain ID still resolve disabled chains', async () => {
    const chain = await load()
    expect(chain.getSupportedChainConfig(ChainId.OsmosisMainnet)).toBeDefined()
    expect(() =>
      chain.mustGetSupportedChainConfig(ChainId.OsmosisMainnet)
    ).not.toThrow()
    expect(chain.getConfiguredChainConfig('akashnet-2')).toBeDefined()
    expect(chain.isSupportedChain(ChainId.OsmosisMainnet)).toBe(true)
  })

  test('addresses and governance names resolve only enabled chains by default', async () => {
    const chain = await load()

    expect(chain.getChainIdsForAddress(COSMOS_ADDRESS)).toEqual([
      ChainId.CosmosHubMainnet,
    ])
    expect(() => chain.getChainIdsForAddress(JUNO_ADDRESS)).toThrow(
      'Unsupported chain'
    )
    expect(
      chain.getChainIdsForAddress(JUNO_ADDRESS, { includeDisabled: true })
    ).toEqual([ChainId.JunoMainnet])

    expect(chain.getConfiguredGovChainByName('cosmos')?.chainId).toBe(
      ChainId.CosmosHubMainnet
    )
    expect(chain.getConfiguredGovChainByName('osmosis')).toBeUndefined()
    expect(
      chain.getConfiguredGovChainByName('osmosis', { includeDisabled: true })
        ?.chainId
    ).toBe(ChainId.OsmosisMainnet)
  })

  test('whitespace and comma separated lists are accepted', async () => {
    const chain = await loadChain({
      NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: ' cosmoshub-4,\nosmosis-1 ',
    })
    expect(chain.getSupportedChains().map((c) => c.chainId)).toEqual([
      ChainId.CosmosHubMainnet,
      ChainId.OsmosisMainnet,
    ])
  })
})

describe('invalid allowlists fail at load', () => {
  test('an unknown chain ID', async () => {
    await expect(
      loadChain({ NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: 'cosmoshub-4,cosmoshub-3x' })
    ).rejects.toThrow(
      'Invalid NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: unknown chain IDs: cosmoshub-3x.'
    )
  })

  test('no supported chain on the current network', async () => {
    // A testnet chain on a mainnet deployment.
    await expect(
      loadChain({ NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: ChainId.JunoTestnet })
    ).rejects.toThrow('is a chain DAO DAO supports on mainnet')
    // A configured governance-only chain.
    await expect(
      loadChain({ NEXT_PUBLIC_SUPPORTED_CHAIN_IDS: 'akashnet-2' })
    ).rejects.toThrow('Invalid NEXT_PUBLIC_SUPPORTED_CHAIN_IDS')
  })
})

describe('indexer switches', () => {
  test('NEXT_PUBLIC_INDEXER_URL=none turns every chain indexer off', async () => {
    const chain = await loadChain({ NEXT_PUBLIC_INDEXER_URL: 'none' })
    const { SUPPORTED_CHAINS, INDEXER_URL } = await import('./constants')

    expect(INDEXER_URL).toBeUndefined()
    expect(
      SUPPORTED_CHAINS.every(
        (c) => c.indexer === SupportedChainIndexerMode.None
      )
    ).toBe(true)
    for (const { chainId } of SUPPORTED_CHAINS) {
      expect(
        chain.chainIsIndexed(
          chainId,
          SupportedChainIndexerMode.Tx,
          SupportedChainIndexerMode.All
        )
      ).toBe(false)
    }
  })

  test('NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS turns one chain off', async () => {
    const chain = await loadChain({
      NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS: ChainId.RegenMainnet,
    })
    expect(chain.getSupportedChainConfig(ChainId.RegenMainnet)?.indexer).toBe(
      SupportedChainIndexerMode.None
    )
    expect(chain.getSupportedChainConfig(ChainId.TerraMainnet)?.indexer).toBe(
      SupportedChainIndexerMode.Tx
    )
  })

  test('the default keeps the configured indexer modes', async () => {
    const chain = await loadChain()
    expect(chain.getSupportedChainConfig(ChainId.RegenMainnet)?.indexer).toBe(
      SupportedChainIndexerMode.Tx
    )
  })

  test('an unknown chain ID fails at load', async () => {
    await expect(
      loadChain({ NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS: 'akashnet-2' })
    ).rejects.toThrow('Invalid NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS')
  })
})

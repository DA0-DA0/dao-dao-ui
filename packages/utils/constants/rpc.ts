import { ChainId } from '@dao-dao/types'

/**
 * Free public RPC endpoints tried, in order, after a chain's preferred RPC in
 * `CHAIN_ENDPOINTS` when it rate-limits or is unavailable. Each answered
 * `status` with CORS headers and the primary's CometBFT version when added.
 * Kept apart from `CHAIN_ENDPOINTS` because the wallet provider iterates that
 * map. No paid providers or API keys.
 */
export const RPC_FALLBACK_ENDPOINTS: Partial<Record<ChainId, string[]>> = {
  [ChainId.JunoMainnet]: [
    'https://juno-rpc.publicnode.com',
    'https://juno-rpc.stakeandrelax.net',
  ],
  [ChainId.OsmosisMainnet]: ['https://osmosis-rpc.polkachu.com'],
  [ChainId.CosmosHubMainnet]: ['https://cosmos-rpc.publicnode.com'],
  [ChainId.NeutronMainnet]: ['https://neutron-rpc.polkachu.com'],
  [ChainId.OraichainMainnet]: ['https://oraichain-rpc.publicnode.com'],
}

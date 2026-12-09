import { ChainId } from '@dao-dao/types'

import { CHAIN_ENDPOINT_OVERRIDES } from './env'

/**
 * Free public RPC endpoints tried, in order, after a chain's preferred RPC in
 * `CHAIN_ENDPOINTS` when it rate-limits or is unavailable. Each answered
 * `status` with CORS headers and the primary's CometBFT version when added.
 * No paid providers or API keys.
 */
const DEFAULT_RPC_FALLBACK_ENDPOINTS: Partial<Record<ChainId, string[]>> = {
  [ChainId.JunoMainnet]: [
    'https://juno-rpc.publicnode.com',
    'https://juno-rpc.stakeandrelax.net',
  ],
  [ChainId.OsmosisMainnet]: ['https://osmosis-rpc.polkachu.com'],
  [ChainId.CosmosHubMainnet]: ['https://cosmos-rpc.publicnode.com'],
  [ChainId.NeutronMainnet]: ['https://neutron-rpc.polkachu.com'],
  [ChainId.OraichainMainnet]: ['https://oraichain-rpc.publicnode.com'],
}

/**
 * RPC endpoints tried, in order, after a chain's preferred RPC for read queries
 * and wallet transactions (see `getRpcsForChainId`): the defaults above, with
 * each chain's `rpcFallbacks` from `NEXT_PUBLIC_CHAIN_ENDPOINTS` replacing its
 * entry. Kept apart from `CHAIN_ENDPOINTS` because the wallet provider iterates
 * that map.
 */
export const RPC_FALLBACK_ENDPOINTS: Partial<Record<string, string[]>> = {
  ...DEFAULT_RPC_FALLBACK_ENDPOINTS,
}
Object.entries(CHAIN_ENDPOINT_OVERRIDES).forEach(
  ([chainId, { rpcFallbacks }]) => {
    if (rpcFallbacks) {
      RPC_FALLBACK_ENDPOINTS[chainId] = rpcFallbacks
    }
  }
)

import { ChainId } from '@dao-dao/types'

import { CHAIN_ENDPOINT_OVERRIDES } from './env'

// Fallback endpoint lists for read queries: RPC below, REST at the end.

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

/**
 * REST endpoints tried, in order, after a chain's preferred REST endpoint when
 * a Secret Network read query fails (see `getLcdsForChainId`): each chain's
 * `restFallbacks` from `NEXT_PUBLIC_CHAIN_ENDPOINTS`. Kept apart from
 * `CHAIN_ENDPOINTS` because the wallet provider iterates that map.
 *
 * There are no built-in REST fallbacks. Add one only for a chain with a
 * built-in preferred REST endpoint (otherwise it would come before
 * cosmos.directory and change the first endpoint the app uses), and only after
 * it was seen answering with CORS headers. No paid providers or API keys.
 */
export const REST_FALLBACK_ENDPOINTS: Partial<Record<string, string[]>> = {}
Object.entries(CHAIN_ENDPOINT_OVERRIDES).forEach(
  ([chainId, { restFallbacks }]) => {
    if (restFallbacks) {
      REST_FALLBACK_ENDPOINTS[chainId] = restFallbacks
    }
  }
)

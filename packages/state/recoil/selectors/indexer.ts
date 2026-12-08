import Pusher from 'pusher-js'
import { selector, selectorFamily, waitForAllSettled } from 'recoil'

import {
  Expiration,
  IndexerFormulaType,
  IndexerUpStatus,
  SupportedChainIndexerMode,
  WithChainId,
} from '@dao-dao/types'
import {
  CommonError,
  WEB_SOCKET_PUSHER_APP_KEY,
  WEB_SOCKET_PUSHER_HOST,
  WEB_SOCKET_PUSHER_PORT,
  getSupportedChains,
} from '@dao-dao/utils'

import {
  DaoProposalSearchResult,
  QueryIndexerOptions,
  SearchDaoProposalsOptions,
  isIndexerQuerySupported,
  queryIndexer,
  queryIndexerUpStatus,
  searchDaoProposals,
} from '../../indexer'
import {
  refreshIndexerUpStatusAtom,
  refreshOpenProposalsAtom,
  refreshWalletProposalStatsAtom,
} from '../atoms'

export type QueryIndexerParams = QueryIndexerOptions & {
  /**
   * Refresh by changing this value.
   */
  id?: number
  /**
   * If there is no fallback query available, still query even if indexer is
   * behind. Defaults to `false`.
   */
  noFallback?: boolean
}

export const queryIndexerSelector = selectorFamily<any, QueryIndexerParams>({
  key: 'queryIndexer',
  get:
    (options) =>
    async ({ get }) => {
      if (!isIndexerQuerySupported(options)) {
        return null
      }

      // If indexer is behind (or its up status cannot be loaded) and there is
      // a fallback, return null so the caller uses its chain query.
      if (!options.noFallback) {
        const caughtUp = get(
          indexerCaughtUpSelector({
            chainId: options.chainId,
            // Manually refresh.
            id: options.id,
          })
        )
        if (!caughtUp) {
          return null
        }
      }

      try {
        return await queryIndexer(options)
      } catch (err) {
        console.error(err)

        return null
      }
    },
})

export const indexerUpStatusSelector = selectorFamily<
  IndexerUpStatus,
  WithChainId<{
    /**
     * If true, does not refresh the indexer status. Defaults to false. This is
     * useful if you want to check the indexer status one time. The refresh
     * occurs periodically to update status on the status page.
     */
    noRefresh?: boolean
    /**
     * Change this value to manually refresh.
     */
    id?: number
  }>
>({
  key: 'indexerUpStatus',
  get:
    ({ noRefresh = false, ...params }) =>
    async ({ get }) => {
      if (!noRefresh) {
        get(refreshIndexerUpStatusAtom)
      }

      return await queryIndexerUpStatus(params)
    },
})

/**
 * Whether or not the indexer is caught up. Unlike `indexerUpStatusSelector`,
 * this never errors: if the up status cannot be loaded (e.g. the indexer is
 * unreachable), the indexer is treated as behind so callers with a chain query
 * fallback use it. Recoil propagates a rejected dependency even when the
 * dependent selector catches the error, so selectors with a fallback must use
 * this instead of `indexerUpStatusSelector`. The result is cached per chain and
 * refresh ID, so a failing indexer is not queried repeatedly.
 *
 * This does not automatically refresh on a period, since some selectors that
 * are not cached use this, and refreshing would cause annoying flickering in
 * the UI.
 */
export const indexerCaughtUpSelector = selectorFamily<
  boolean,
  WithChainId<{
    /**
     * Change this value to manually refresh.
     */
    id?: number
  }>
>({
  key: 'indexerCaughtUp',
  get:
    ({ chainId }) =>
    async () => {
      try {
        return (await queryIndexerUpStatus({ chainId })).caughtUp
      } catch (err) {
        if (
          !(err instanceof Error) ||
          err.message !== CommonError.NoIndexerForChain
        ) {
          console.error(err)
        }
        return false
      }
    },
})

export const queryAccountIndexerSelector = selectorFamily<
  any,
  Omit<QueryIndexerParams, 'type' | 'address'> & {
    walletAddress: string
  }
>({
  key: 'queryAccountIndexer',
  get:
    ({ walletAddress: address, ...params }) =>
    ({ get }) =>
      get(
        queryIndexerSelector({
          type: IndexerFormulaType.Account,
          address,
          ...params,
        })
      ),
})

export const queryContractIndexerSelector = selectorFamily<
  any,
  Omit<QueryIndexerParams, 'type' | 'address'> & {
    contractAddress: string
  }
>({
  key: 'queryContractIndexer',
  get:
    ({ contractAddress: address, ...params }) =>
    ({ get }) =>
      get(
        queryIndexerSelector({
          type: IndexerFormulaType.Contract,
          address,
          ...params,
        })
      ),
})

export const queryGenericIndexerSelector = selectorFamily<
  any,
  Omit<QueryIndexerParams, 'type' | 'address'>
>({
  key: 'queryGenericIndexer',
  get:
    (params) =>
    ({ get }) =>
      get(
        queryIndexerSelector({
          type: IndexerFormulaType.Generic,
          ...params,
        })
      ),
})

export const queryValidatorIndexerSelector = selectorFamily<
  any,
  Omit<QueryIndexerParams, 'type' | 'address'> & {
    validatorOperatorAddress: string
  }
>({
  key: 'queryValidatorIndexer',
  get:
    ({ validatorOperatorAddress: address, ...params }) =>
    ({ get }) =>
      get(
        queryIndexerSelector({
          type: IndexerFormulaType.Validator,
          address,
          ...params,
        })
      ),
})

/**
 * Get recent DAO proposals for a chain.
 */
export const chainRecentDaoProposalsSelector = selectorFamily<
  DaoProposalSearchResult[],
  Omit<SearchDaoProposalsOptions, 'recentFirst' | 'excludeHidden'>
>({
  key: 'chainRecentDaoProposals',
  get: (options) => async () =>
    await searchDaoProposals({
      ...options,
      recentFirst: true,
      excludeHidden: true,
    }),
})

/**
 * Get recent DAO proposals across all supported chains.
 */
export const recentDaoProposalsSelector = selectorFamily<
  DaoProposalSearchResult[],
  Omit<SearchDaoProposalsOptions, 'chainId'>
>({
  key: 'recentDaoProposals',
  get:
    (options) =>
    async ({ get }) => {
      const chains = getSupportedChains({
        indexer: SupportedChainIndexerMode.All,
      })

      // Get options.limit most recent across all chains by getting
      // options.limit most recent per-chain, sorting, and then slicing only the
      // first options.limit.
      const all = get(
        waitForAllSettled(
          chains.map(({ chainId }) =>
            chainRecentDaoProposalsSelector({
              ...options,
              chainId,
            })
          )
        )
      )
        .flatMap((loadable) => loadable.valueMaybe() || [])
        // Most recent first.
        .sort(
          (a, b) =>
            b.value.proposal.start_height - a.value.proposal.start_height
        )
        // Get N most recent across all chains.
        .slice(0, options.limit)

      return all
    },
})

export const openProposalsSelector = selectorFamily<
  {
    proposalModuleAddress: string
    proposals: {
      id: number
      proposal: { start_height: number; expiration: Expiration }
      voted?: boolean
    }[]
  }[],
  WithChainId<{ coreAddress: string; address?: string }>
>({
  key: 'openProposals',
  get:
    ({ coreAddress, chainId, address }) =>
    ({ get }) => {
      const id = get(refreshOpenProposalsAtom)
      const openProposals = get(
        queryContractIndexerSelector({
          contractAddress: coreAddress,
          formula: 'daoCore/openProposals',
          chainId,
          id,
          args: { address },
          noFallback: true,
          allowedModes: [
            SupportedChainIndexerMode.Tx,
            SupportedChainIndexerMode.All,
          ],
        })
      )
      return openProposals ?? []
    },
})

export const walletProposalStatsSelector = selectorFamily<
  {
    created: number
    votesCast: number
  },
  WithChainId<{ address: string }>
>({
  key: 'walletProposalStats',
  get:
    ({ address, chainId }) =>
    ({ get }) => {
      const id = get(refreshWalletProposalStatsAtom)
      const stats = get(
        queryAccountIndexerSelector({
          walletAddress: address,
          formula: 'proposals/stats',
          chainId,
          id,
          noFallback: true,
        })
      )

      return (
        stats || {
          created: 0,
          votesCast: 0,
        }
      )
    },
})

export const indexerWebSocketSelector = selector({
  key: 'indexerWebSocket',
  // Undefined when the websocket is turned off on this deployment.
  get: () =>
    WEB_SOCKET_PUSHER_HOST
      ? new Pusher(WEB_SOCKET_PUSHER_APP_KEY, {
          wsHost: WEB_SOCKET_PUSHER_HOST,
          wsPort: WEB_SOCKET_PUSHER_PORT,
          wssPort: WEB_SOCKET_PUSHER_PORT,
          forceTLS: true,
          disableStats: true,
          enabledTransports: ['ws', 'wss'],
          disabledTransports: ['sockjs', 'xhr_streaming', 'xhr_polling'],
        })
      : undefined,
  // Client must be internally mutable.
  dangerouslyAllowMutability: true,
})

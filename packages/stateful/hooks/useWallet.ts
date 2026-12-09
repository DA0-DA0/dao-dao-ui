import { toHex } from '@cosmjs/encoding'
import { OfflineSigner } from '@cosmjs/proto-signing'
import { SigningStargateClient } from '@cosmjs/stargate'
import { ChainContext, WalletAccount } from '@cosmos-kit/core'
import { useChain, useManager } from '@cosmos-kit/react-lite'
import { SecretUtils } from '@keplr-wallet/types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRecoilValue, useSetRecoilState } from 'recoil'

import { chainQueries } from '@dao-dao/state/query'
import {
  refreshWalletBalancesIdAtom,
  walletChainIdAtom,
} from '@dao-dao/state/recoil'
import { makeGetSignerOptions } from '@dao-dao/state/utils'
import {
  useChainContextIfAvailable,
  useDependencyTrackedQueryClient,
  useUpdatingRef,
} from '@dao-dao/stateless'
import { AnyChain, LoadingData } from '@dao-dao/types'
import {
  SecretSigningCosmWasmClient,
  SupportedSigningCosmWasmClient,
  getLcdForChainId,
  getSecretSigningCosmWasmClientForChainId,
  getSigningCosmWasmClientForChainId,
  getSigningStargateClientForChainId,
  getSupportedChains,
  isSecretNetwork,
  maybeGetChainForChainId,
} from '@dao-dao/utils'

import { useQueryLoadingData } from './query'

export type UseWalletOptions = {
  /**
   * If undefined, defaults to current chain context. If not in a chain context,
   * falls back to first supported chain.
   */
  chainId?: string
  /**
   * If true, will return `account` and `hexPublicKey` in response.
   */
  loadAccount?: boolean
  /**
   * If true, attempt connection if wallet is connected to a different chain but
   * not the current one.
   */
  attemptConnection?: boolean
}

/**
 * cosmos-kit chain context members that query or sign over cosmos-kit's own
 * endpoint list instead of the deployment's (see `getRpcsForChainId`). Use the
 * signing clients below instead.
 */
type ChainContextEndpointMembers =
  | 'getRpcEndpoint'
  | 'getRestEndpoint'
  | 'getStargateClient'
  | 'getCosmWasmClient'
  | 'getSigningStargateClient'
  | 'getSigningCosmWasmClient'
  | 'getNameService'
  | 'estimateFee'
  | 'sign'
  | 'broadcast'
  | 'signAndBroadcast'

type SignerOptions = [
  /**
   * The preferred signer type. Defaults to 'amino'.
   */
  preferredSignType?: 'direct' | 'amino',
  /**
   * Whether or not to allow signer fallback if preferred doesn't exist.
   * Defaults to true.
   */
  allowFallback?: boolean,
]

export type UseWalletReturn = Omit<
  ChainContext,
  'chain' | ChainContextEndpointMembers
> & {
  // Use chain from our version of the chain-registry.
  chain: AnyChain
  account: WalletAccount | undefined
  hexPublicKey: LoadingData<string>
  /**
   * Fetch the Secret Network signing client for the current wallet.
   */
  getSecretSigningCosmWasmClient: () => Promise<SecretSigningCosmWasmClient>
  /**
   * Fetch the relevant signing client for the current wallet. It uses the
   * chain's shared RPC transport, so it follows the same endpoint list as read
   * queries.
   */
  getSigningClient: (
    ...options: SignerOptions
  ) => Promise<SupportedSigningCosmWasmClient>
  /**
   * Fetch a Stargate signing client for the current wallet over the chain's
   * shared RPC transport. Replaces cosmos-kit's, which uses its own endpoints.
   */
  getSigningStargateClient: (
    ...options: SignerOptions
  ) => Promise<SigningStargateClient>
  /**
   * Fetch SecretUtils from the wallet if available.
   */
  getSecretUtils: () => SecretUtils
  /**
   * Refresh wallet balances.
   */
  refreshBalances: () => void
}

export const useWallet = ({
  chainId,
  loadAccount = false,
  attemptConnection = false,
}: UseWalletOptions = {}): UseWalletReturn => {
  const walletChainId = useRecoilValue(walletChainIdAtom)
  const { chain: currentChain } = useChainContextIfAvailable() ?? {}
  const { getWalletRepo } = useManager()

  // If chainId passed, use that. Otherwise, use current chain context. If not
  // in a chain context, fallback to global wallet chain setting. If chain
  // invalid, fallback to first supported.
  const chain =
    (chainId
      ? maybeGetChainForChainId(chainId)
      : currentChain || maybeGetChainForChainId(walletChainId)) ||
    getSupportedChains()[0].chain

  const _walletChain = useChain(chain.chainName, false)
  // Memoize wallet chain since it changes every render. The hook above forces
  // re-render when address changes, so this is safe.
  const walletChainRef = useUpdatingRef(_walletChain)

  // Chain of main wallet connection.
  const mainWalletChainId = useRecoilValue(walletChainIdAtom)
  // Get main wallet connection.
  const mainWallet = getWalletRepo(
    maybeGetChainForChainId(mainWalletChainId)?.chainName || chain.chainName
  )?.current
  const mainWalletConnected = !!mainWallet?.isWalletConnected
  // Memoize wallet chain since it changes every render. The hook above forces
  // re-render when address changes, so this is safe.
  const mainWalletRef = useUpdatingRef(mainWallet)

  // Only attempt connection once per enable.
  const attemptedConnection = useRef(false)
  // Reset so that we re-attempt connection if this becomes enabled again.
  useEffect(() => {
    if (!attemptConnection) {
      attemptedConnection.current = false
    }
  }, [attemptConnection])

  const connect = useCallback(() => {
    if (mainWalletConnected && mainWalletRef.current) {
      return walletChainRef.current.walletRepo
        .connect(mainWalletRef.current.walletName, false)
        .catch(console.error)
    } else {
      return walletChainRef.current.connect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mainWalletConnected,
    chain.chainName,
    walletChainRef.current.wallet?.name,
    walletChainRef.current.status,
  ])

  // Attempt auto-connection if main wallet is connected, we are not, and we
  // haven't attempted it before.
  useEffect(() => {
    if (
      attemptConnection &&
      !attemptedConnection.current &&
      !_walletChain.isWalletConnected &&
      mainWalletConnected &&
      mainWalletRef.current
    ) {
      attemptedConnection.current = true
      connect()
    }
  }, [
    mainWalletConnected,
    attemptConnection,
    connect,
    _walletChain.isWalletConnected,
    mainWalletRef,
  ])

  const [account, setAccount] = useState<WalletAccount>()
  const [hexPublicKeyData, setHexPublicKeyData] = useState<string>()

  const hexPublicKeyFromChain = useQueryLoadingData(
    _walletChain.address && loadAccount
      ? chainQueries.walletHexPublicKey({
          chainId: _walletChain.chain.chain_id,
          address: _walletChain.address,
        })
      : undefined,
    undefined
  )

  // Load account and public key data when wallet is connected or it changes.
  useEffect(() => {
    if (!loadAccount) {
      return
    }

    if (!walletChainRef.current.isWalletConnected) {
      setAccount(undefined)
      setHexPublicKeyData(undefined)
      return
    }

    // If connected and account not loaded, set state.
    if (account?.address !== walletChainRef.current.address) {
      ;(async () => {
        try {
          const account = await walletChainRef.current.getAccount()
          setAccount(account)
          setHexPublicKeyData(account && toHex(account.pubkey))
        } catch (err) {
          console.error('Wallet account loading error', err)
        }
      })()
    }
  }, [
    account?.address,
    loadAccount,
    walletChainRef,
    walletChainRef.current.address,
    walletChainRef.current.chain.chain_id,
    walletChainRef.current.status,
  ])

  // Pre-fetch dynamic gas price for this chain when the wallet is used.
  const queryClient = useDependencyTrackedQueryClient()
  useEffect(() => {
    queryClient.prefetchQuery({
      ...chainQueries.dynamicGasPrice({ chainId: chain.chainId }),
      // Make stale in less than a minute so it refreshes in the
      // `useAutoRefreshData` hook that runs every minute.
      staleTime: 50 * 1000,
    })
  }, [queryClient, chain.chainId])

  const setRefreshWalletBalancesId = useSetRecoilState(
    refreshWalletBalancesIdAtom(walletChainRef.current.address ?? '')
  )
  const refreshBalances = useCallback(() => {
    const address = walletChainRef.current.address

    // Refresh Recoil balance selectors.
    setRefreshWalletBalancesId((id) => id + 1)

    // Invalidate native balances and staked balances.
    queryClient.invalidate([
      'chain',
      'nativeBalance',
      {
        chainId,
        ...(address && { address }),
      },
    ])
    queryClient.invalidate([
      'chain',
      'nativeStakedBalance',
      {
        chainId,
        ...(address && { address }),
      },
    ])
    queryClient.invalidate(
      chainQueries.nativeDelegationInfo({
        chainId,
        ...(address && { address }),
      } as any)
    )
  }, [chainId, queryClient, setRefreshWalletBalancesId, walletChainRef])

  const response = useMemo(
    (): UseWalletReturn => {
      // TODO(secret): support different enigma utils sources based on connected
      // wallet
      const getSecretUtils = () => {
        const secretUtils = window.keplr?.getEnigmaUtils(chain.chainId)
        if (!secretUtils) {
          throw new Error('No Secret utils found')
        }
        return secretUtils
      }

      // Get Secret Network signing client with Keplr's encryption utils.
      const getSecretSigningCosmWasmClient = async () => {
        if (!isSecretNetwork(chain.chainId)) {
          throw new Error('Not on Secret Network')
        }

        const signer = walletChainRef.current.getOfflineSignerAmino()

        return await getSecretSigningCosmWasmClientForChainId(
          chain.chainId,
          signer,
          makeGetSignerOptions(queryClient)(chain.chainName),
          {
            url: getLcdForChainId(chain.chainId),
            chainId: chain.chainId,
            wallet: signer,
            walletAddress: walletChainRef.current.address,
            encryptionUtils: getSecretUtils(),
          }
        )
      }

      const getSigner = (
        preferredSignType: 'direct' | 'amino' = 'amino',
        allowFallback = true
      ): OfflineSigner => {
        let signer: OfflineSigner
        try {
          signer =
            preferredSignType === 'direct'
              ? walletChainRef.current.getOfflineSignerDirect()
              : walletChainRef.current.getOfflineSignerAmino()
        } catch (err) {
          console.error('Failed to get preferred signer', err)

          // Fallback to any signer if preferred signer is unavailable.
          if (allowFallback) {
            signer = walletChainRef.current.getOfflineSigner()
          } else {
            throw new Error(`${preferredSignType} signer not available.`, {
              cause: err,
            })
          }
        }

        return signer
      }

      const getSigningCosmWasmClient = async (...options: SignerOptions) =>
        await getSigningCosmWasmClientForChainId(
          chain.chainId,
          getSigner(...options),
          makeGetSignerOptions(queryClient)(chain.chainName)
        )

      const getSigningStargateClient = async (...options: SignerOptions) =>
        await getSigningStargateClientForChainId(
          chain.chainId,
          getSigner(...options),
          makeGetSignerOptions(queryClient)(chain.chainName)
        )

      // Get relevant signing client based on chain.
      const getSigningClient: () => Promise<SupportedSigningCosmWasmClient> =
        isSecretNetwork(chain.chainId)
          ? getSecretSigningCosmWasmClient
          : getSigningCosmWasmClient

      return {
        ...walletChainRef.current,
        chainWallet:
          walletChainRef.current.chainWallet ||
          // Fallback to getting chain wallet from repo if not set on
          // walletChain. This won't be set if the walletChain is disconnected.
          (mainWalletRef.current
            ? getWalletRepo(chain.chainName).getWallet(
                mainWalletRef.current.walletName
              )
            : undefined),
        connect,
        // Use chain from our version of the chain-registry.
        chain,
        account,
        hexPublicKey: hexPublicKeyData
          ? { loading: false, data: hexPublicKeyData }
          : !hexPublicKeyFromChain.loading && hexPublicKeyFromChain.data
            ? { loading: false, data: hexPublicKeyFromChain.data }
            : { loading: true },
        getSecretSigningCosmWasmClient,
        getSigningClient,
        getSigningStargateClient,
        getSecretUtils,
        refreshBalances,
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      connect,
      account,
      chain,
      hexPublicKeyData,
      walletChainRef.current?.address,
      walletChainRef.current?.chain.chain_id,
      walletChainRef.current?.status,
      hexPublicKeyFromChain,
      queryClient,
      refreshBalances,
    ]
  )

  return response
}

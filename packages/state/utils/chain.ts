import { Chain } from '@chain-registry/types'
import { SigningCosmWasmClientOptions } from '@cosmjs/cosmwasm-stargate'
import type { OfflineSigner } from '@cosmjs/proto-signing'
import type { SigningStargateClient } from '@cosmjs/stargate'

import { IQueryClient, getAminoTypes, getTypesRegistry } from '@dao-dao/types'
import {
  getChainForChainName,
  getSigningStargateClientForChainId,
} from '@dao-dao/utils'

import { DynamicGasPrice } from './DynamicGasPrice'

/**
 * Fetch the signer options for the given chain ID. getSignerOptions function
 * signature is defined by cosmos-kit.
 */
export const makeGetSignerOptions =
  (queryClient: IQueryClient) =>
  (chainOrName: Chain | string): SigningCosmWasmClientOptions => {
    const chain =
      typeof chainOrName === 'string'
        ? getChainForChainName(chainOrName)
        : getChainForChainName(chainOrName.chain_name)

    // Chains without fee tokens configured will error.
    let gasPrice
    try {
      gasPrice = new DynamicGasPrice(queryClient, chain)
    } catch {}

    return {
      gasPrice,
      registry: getTypesRegistry(),
      aminoTypes: getAminoTypes(),
    }
  }

/**
 * cosmos-kit's `ChainWalletBase.getSigningStargateClient`, but over the chain's
 * shared RPC transport (see `getCometClientForChainId`) instead of cosmos-kit's
 * own endpoint list, so it uses the deployment's endpoints and fallbacks.
 */
export const getSigningStargateClientForChainWallet = async (
  chainWallet: {
    chainId: string
    chainName: string
    offlineSigner?: OfflineSigner
    initOfflineSigner: () => Promise<void>
  },
  queryClient: IQueryClient
): Promise<SigningStargateClient> => {
  if (!chainWallet.offlineSigner) {
    await chainWallet.initOfflineSigner()
  }
  if (!chainWallet.offlineSigner) {
    throw new Error('Wallet signer is not available.')
  }

  return await getSigningStargateClientForChainId(
    chainWallet.chainId,
    chainWallet.offlineSigner,
    makeGetSignerOptions(queryClient)(chainWallet.chainName)
  )
}

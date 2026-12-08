import { atom, atomFamily } from 'recoil'

import {
  SupportedSigningCosmWasmClient,
  getConfiguredChains,
  getDefaultChainId,
  getSupportedChains,
} from '@dao-dao/utils'

import { localStorageEffect } from '../effects'

export const signingCosmWasmClientAtom = atomFamily<
  SupportedSigningCosmWasmClient | undefined,
  { chainId: string }
>({
  key: 'signingCosmWasmClient',
  dangerouslyAllowMutability: true,
})

export const walletChainIdAtom = atom<string>({
  key: 'walletChainId',
  default: getDefaultChainId(),
  effects: [
    localStorageEffect(JSON.stringify, (jsonValue: string) => {
      const value = JSON.parse(jsonValue)
      // If no configured chain enabled on this deployment matches, set to
      // default.
      return getConfiguredChains().some(({ chain }) => chain.chainId === value)
        ? value
        : (getSupportedChains()[0]?.chainId ?? getDefaultChainId())
    }),
  ],
})

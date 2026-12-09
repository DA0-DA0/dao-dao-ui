import type { OfflineSigner } from '@cosmjs/proto-signing'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { ChainId, IQueryClient } from '@dao-dao/types'
import { getSigningStargateClientForChainId } from '@dao-dao/utils'

import { getSigningStargateClientForChainWallet } from './chain'

vi.mock('@dao-dao/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dao-dao/utils')>()),
  getSigningStargateClientForChainId: vi.fn(async () => ({ client: true })),
}))

const queryClient = {} as IQueryClient
const signer = { getAccounts: async () => [] } as unknown as OfflineSigner

describe('getSigningStargateClientForChainWallet', () => {
  beforeEach(() => {
    vi.mocked(getSigningStargateClientForChainId).mockClear()
  })

  test('uses the wallet signer over the chain transport', async () => {
    const initOfflineSigner = vi.fn(async () => {})

    const client = await getSigningStargateClientForChainWallet(
      {
        chainId: ChainId.JunoMainnet,
        chainName: 'juno',
        offlineSigner: signer,
        initOfflineSigner,
      },
      queryClient
    )

    expect(client).toEqual({ client: true })
    expect(initOfflineSigner).not.toHaveBeenCalled()
    expect(getSigningStargateClientForChainId).toHaveBeenCalledWith(
      ChainId.JunoMainnet,
      signer,
      expect.objectContaining({
        registry: expect.anything(),
        aminoTypes: expect.anything(),
      })
    )
  })

  test('initializes the signer when the wallet has none yet', async () => {
    const chainWallet: Parameters<
      typeof getSigningStargateClientForChainWallet
    >[0] = {
      chainId: ChainId.JunoMainnet,
      chainName: 'juno',
      initOfflineSigner: vi.fn(async () => {
        chainWallet.offlineSigner = signer
      }),
    }

    await getSigningStargateClientForChainWallet(chainWallet, queryClient)

    expect(chainWallet.initOfflineSigner).toHaveBeenCalledTimes(1)
    expect(vi.mocked(getSigningStargateClientForChainId).mock.calls[0][1]).toBe(
      signer
    )
  })

  test('throws when the wallet cannot provide a signer', async () => {
    await expect(
      getSigningStargateClientForChainWallet(
        {
          chainId: ChainId.JunoMainnet,
          chainName: 'juno',
          initOfflineSigner: async () => {},
        },
        queryClient
      )
    ).rejects.toThrow('Wallet signer is not available.')
    expect(getSigningStargateClientForChainId).not.toHaveBeenCalled()
  })
})

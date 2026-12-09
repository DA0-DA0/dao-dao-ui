import { fromBech32, toBase64 } from '@cosmjs/encoding'
import { OfflineSigner } from '@cosmjs/proto-signing'
import { CometClient } from '@cosmjs/tendermint-rpc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { secretAddressFromBytesOrBech32 } from './address'
import { SecretCosmWasmClient } from './client'
import { SecretSigningCosmWasmClient } from './signingClient'

const REST_URL = 'https://rest.secret.test'
const CONTRACT = 'secret18vd8fpwxzck93qlwghaj6arh4p7c5n8978vsyg'
const CREATOR = 'secret1qx5pppsfrqwlnmxj7prpx8rysxm2u5vzx6jm8a'
const CREATOR_BYTES = fromBech32(CREATOR).data

// Response body of /compute/v1beta1/info/{contract_address} as returned by a
// public Secret Network mainnet REST endpoint on 2026-12-09.
const contractInfoResponse = (
  creator: unknown,
  admin = ''
): Record<string, unknown> => ({
  contract_address: CONTRACT,
  contract_info: {
    code_id: '1',
    creator,
    label: 'addition',
    created: null,
    ibc_port_id: '',
    admin,
    admin_proof: null,
    require_governance: false,
  },
})

describe('secretAddressFromBytesOrBech32', () => {
  it('returns a bech32 string as-is', () => {
    expect(secretAddressFromBytesOrBech32(CREATOR)).toBe(CREATOR)
  })

  it('encodes raw bytes', () => {
    expect(secretAddressFromBytesOrBech32(CREATOR_BYTES)).toBe(CREATOR)
  })

  it('encodes base64 bytes', () => {
    expect(secretAddressFromBytesOrBech32(toBase64(CREATOR_BYTES))).toBe(
      CREATOR
    )
  })
})

const makeClients = async () => {
  const secretOptions = { url: REST_URL, chainId: 'secret-4' }
  const signer: OfflineSigner = {
    getAccounts: async () => [],
    signDirect: async () => {
      throw new Error('not used')
    },
  }
  return [
    [
      'SecretCosmWasmClient',
      await SecretCosmWasmClient.secretCreate(
        undefined as unknown as CometClient,
        secretOptions
      ),
    ],
    [
      'SecretSigningCosmWasmClient',
      await SecretSigningCosmWasmClient.secretCreateWithSigner(
        undefined as unknown as CometClient,
        signer,
        {},
        secretOptions
      ),
    ],
  ] as const
}

describe('getContract', () => {
  let body: Record<string, unknown>
  const fetchMock = vi.fn(
    async (_url: string) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
  )

  // secretjs replaces the global fetch when it is imported under Node, so stub
  // it after the imports above.
  beforeEach(() => {
    fetchMock.mockClear()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    ['a bech32 string (real REST shape)', CREATOR],
    // JSON cannot carry raw bytes, so a REST response could only encode them
    // as base64. The raw bytes case is covered above.
    ['base64 bytes', toBase64(CREATOR_BYTES)],
  ])('returns the bech32 creator when creator is %s', async (_, creator) => {
    body = contractInfoResponse(creator)

    for (const [, client] of await makeClients()) {
      await expect(client.getContract(CONTRACT)).resolves.toEqual({
        address: CONTRACT,
        codeId: 1,
        creator: CREATOR,
        admin: undefined,
        label: 'addition',
        ibcPortId: undefined,
      })
    }

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][0]).toMatch(
      `${REST_URL}/compute/v1beta1/info/${CONTRACT}`
    )
  })

  it('returns a bech32 admin as-is', async () => {
    body = contractInfoResponse(CREATOR, CREATOR)

    for (const [, client] of await makeClients()) {
      expect((await client.getContract(CONTRACT)).admin).toBe(CREATOR)
    }
  })
})

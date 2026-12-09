import { fromBase64, fromBech32, toBech32 } from '@cosmjs/encoding'

/**
 * Normalize an address field from a Secret Network compute query into a
 * bech32 address.
 *
 * secretjs types address fields like `contract_info.creator` as `Uint8Array`,
 * but the REST API actually returns them as bech32 strings (for example
 * `secret1...`), so those are returned as-is. Raw bytes, or a base64 string of
 * the bytes, are encoded with the `secret` prefix.
 */
export const secretAddressFromBytesOrBech32 = (
  address: Uint8Array | string
): string => {
  if (typeof address !== 'string') {
    return toBech32('secret', address)
  }

  try {
    fromBech32(address)
    return address
  } catch {
    // Not bech32, so expect base64-encoded bytes.
  }

  return toBech32('secret', fromBase64(address))
}

import { makeFileFormData, readJsonResponse } from './http'
import { UploadInput, UploadProvider } from './types'

/**
 * Upload to a self-hosted IPFS Kubo node through its RPC API. The RPC API must
 * never be reachable from the public internet; only this server should reach
 * it.
 *
 * https://docs.ipfs.tech/reference/kubo/rpc/#api-v0-add
 */
export const createKuboUploadProvider = ({
  apiUrl,
  authorization,
}: {
  apiUrl: string
  /**
   * Optional full `Authorization` header value.
   */
  authorization?: string
}): UploadProvider => ({
  id: 'kubo',
  upload: async (input: UploadInput) => {
    const response = await fetch(
      `${apiUrl.replace(/\/+$/, '')}/api/v0/add?pin=true&cid-version=1`,
      {
        method: 'POST',
        headers: authorization ? { Authorization: authorization } : undefined,
        body: makeFileFormData(input),
      }
    )

    const body = await readJsonResponse('Kubo', response)
    const cid = body?.Hash
    if (typeof cid !== 'string' || !cid) {
      throw new Error('No CID found.')
    }

    return cid
  },
})

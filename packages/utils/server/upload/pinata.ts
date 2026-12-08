import { makeFileFormData, readJsonResponse } from './http'
import { UploadInput, UploadProvider } from './types'

export const PINATA_UPLOAD_URL = 'https://uploads.pinata.cloud/v3/files'

/**
 * Upload to Pinata's public IPFS network.
 *
 * https://docs.pinata.cloud/api-reference/endpoint/upload-a-file
 */
export const createPinataUploadProvider = ({
  jwt,
}: {
  jwt: string
}): UploadProvider => ({
  id: 'pinata',
  upload: async (input: UploadInput) => {
    const form = makeFileFormData(input)
    form.append('network', 'public')
    form.append('name', input.path)

    const response = await fetch(PINATA_UPLOAD_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
      body: form,
    })

    const body = await readJsonResponse('Pinata', response)
    const cid = body?.data?.cid
    if (typeof cid !== 'string' || !cid) {
      throw new Error('No CID found.')
    }

    return cid
  },
})

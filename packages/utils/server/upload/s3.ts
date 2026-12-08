import { HeadObjectCommand, PutObjectCommand, S3 } from '@aws-sdk/client-s3'

import { UploadInput, UploadProvider, UploadProviderId } from './types'

export type S3UploadProviderConfig = {
  id: Extract<UploadProviderId, 'filebase' | 's3'>
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  /**
   * The object metadata key the service stores the IPFS CID under. The CID is
   * read from the `x-amz-meta-<key>` response header of the upload and, if
   * absent, from the object's metadata.
   */
  cidMetadataKey: string
}

/**
 * Upload to an S3-compatible service that pins objects to IPFS and exposes the
 * CID as object metadata, such as Filebase.
 *
 * https://docs.filebase.com/code-development-+-sdks/sdk-examples-pinning-files-and-folders-to-ipfs/aws-sdk-for-javascript#aws-sdk-v3
 */
export const createS3UploadProvider = ({
  id,
  endpoint,
  region,
  bucket,
  accessKeyId,
  secretAccessKey,
  cidMetadataKey,
}: S3UploadProviderConfig): UploadProvider => ({
  id,
  upload: async ({ data, path, contentType }: UploadInput) => {
    const client = new S3({
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      endpoint,
      region,
      forcePathStyle: true,
    })

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: path,
      ContentType: contentType,
      Body: data,
      ACL: 'public-read',
    })

    // Read the CID from the response headers.
    let cid: string | undefined
    const header = `x-amz-meta-${cidMetadataKey.toLowerCase()}`
    command.middlewareStack.add(
      (next) => async (args) => {
        // Check if request is incoming as middleware works both ways
        const response = await next(args)
        if (!(response.response as any).statusCode) return response

        const value = (response.response as any).headers?.[header]
        if (typeof value === 'string' && value) {
          cid = value
        }

        return response
      },
      {
        step: 'build',
        name: 'addCidToOutput',
      }
    )

    await client.send(command)

    // Fall back to reading the object's metadata.
    if (!cid) {
      const head = await client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: path,
        })
      )
      const metadata = Object.fromEntries(
        Object.entries(head.Metadata ?? {}).map(([key, value]) => [
          key.toLowerCase(),
          value,
        ])
      )
      cid = metadata[cidMetadataKey.toLowerCase()] || undefined
    }

    if (!cid) {
      throw new Error('No CID found.')
    }

    return cid
  },
})

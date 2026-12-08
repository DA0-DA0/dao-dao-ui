export type UploadProviderId = 'filebase' | 's3' | 'pinata' | 'kubo'

export const UPLOAD_PROVIDER_IDS: readonly UploadProviderId[] = [
  'filebase',
  's3',
  'pinata',
  'kubo',
]

export type UploadInput = {
  /**
   * Data to upload.
   */
  data: Buffer | string
  /**
   * File path, for example `abc123.png` or `abc123/metadata.json`.
   */
  path: string
  /**
   * Optional content type.
   */
  contentType?: string
}

/**
 * A storage service that pins uploaded files to IPFS.
 */
export interface UploadProvider {
  readonly id: UploadProviderId
  /**
   * Upload the data and resolve its IPFS CID.
   */
  upload(input: UploadInput): Promise<string>
}

export const UPLOADS_DISABLED_MESSAGE =
  'File uploads are not configured on this deployment.'

/**
 * Thrown when no upload storage is configured.
 */
export class UploadsDisabledError extends Error {
  constructor() {
    super(UPLOADS_DISABLED_MESSAGE)
    this.name = 'UploadsDisabledError'
  }
}

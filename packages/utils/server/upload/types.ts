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

/**
 * Server-side environment variables that configure upload storage and upload
 * protection. They are read when a request is handled, not at build time. See
 * DEPLOYMENT.md.
 */
export const UPLOAD_ENV_VARIABLES = [
  'UPLOAD_PROVIDER',
  'FILEBASE_ACCESS_KEY_ID',
  'FILEBASE_SECRET_ACCESS_KEY',
  'FILEBASE_BUCKET',
  'UPLOAD_S3_ENDPOINT',
  'UPLOAD_S3_REGION',
  'UPLOAD_S3_BUCKET',
  'UPLOAD_S3_ACCESS_KEY_ID',
  'UPLOAD_S3_SECRET_ACCESS_KEY',
  'UPLOAD_S3_CID_METADATA_KEY',
  'UPLOAD_PINATA_JWT',
  'UPLOAD_KUBO_API_URL',
  'UPLOAD_KUBO_AUTHORIZATION',
  'UPLOAD_AUTH',
  'UPLOAD_RATE_LIMIT_MAX',
  'UPLOAD_RATE_LIMIT_GLOBAL_MAX',
  'UPLOAD_RATE_LIMIT_WINDOW_SECONDS',
  'UPLOAD_RATE_LIMIT_IP_HEADER',
] as const

/**
 * The environment the upload settings are read from. `VERCEL` is set by the
 * platform, not by an operator, so it is not in `UPLOAD_ENV_VARIABLES`.
 */
export type UploadEnv = Partial<
  Record<(typeof UPLOAD_ENV_VARIABLES)[number] | 'VERCEL', string | undefined>
>

/**
 * Thrown when a client has used up an upload rate limit.
 */
export class UploadRateLimitedError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super(
      `Too many uploads. Try again in ${
        retryAfterSeconds < 60
          ? `${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'}`
          : `${Math.ceil(retryAfterSeconds / 60)} minute${
              Math.ceil(retryAfterSeconds / 60) === 1 ? '' : 's'
            }`
      }.`
    )
    this.name = 'UploadRateLimitedError'
  }
}

/**
 * Thrown when uploads require a wallet login and the request has no valid one.
 */
export class UploadUnauthorizedError extends Error {
  constructor() {
    super('Log in with your wallet to upload files.')
    this.name = 'UploadUnauthorizedError'
  }
}

/**
 * Thrown when the login cannot be checked because the profile service did not
 * answer as expected.
 */
export class UploadAuthUnavailableError extends Error {
  constructor() {
    super('Could not verify your login right now. Try again shortly.')
    this.name = 'UploadAuthUnavailableError'
  }
}

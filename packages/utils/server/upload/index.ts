import { createKuboUploadProvider } from './kubo'
import { createPinataUploadProvider } from './pinata'
import { createS3UploadProvider } from './s3'
import {
  UPLOAD_PROVIDER_IDS,
  UploadProvider,
  UploadProviderId,
  UploadsDisabledError,
} from './types'

export * from './kubo'
export * from './pinata'
export * from './s3'
export * from './types'

/**
 * Server-side environment variables that configure upload storage. They are
 * read when a request is handled, not at build time. See DEPLOYMENT.md.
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
] as const

type UploadEnv = Partial<
  Record<(typeof UPLOAD_ENV_VARIABLES)[number], string | undefined>
>

const read = (env: UploadEnv, name: keyof UploadEnv) => {
  const value = env[name]?.trim()
  return value ? value : undefined
}

/**
 * Pick the upload provider from the environment: `UPLOAD_PROVIDER` when set,
 * otherwise Filebase when all three `FILEBASE_*` values are set, otherwise
 * none. An explicit provider with a missing required value, or an unknown
 * provider, logs an error naming the variable (never a value) and resolves to
 * undefined so uploads are turned off.
 */
export const resolveUploadProvider = (
  env: UploadEnv = process.env as UploadEnv
): UploadProvider | undefined => {
  const requested = read(env, 'UPLOAD_PROVIDER')?.toLowerCase()

  const filebase = {
    accessKeyId: read(env, 'FILEBASE_ACCESS_KEY_ID'),
    secretAccessKey: read(env, 'FILEBASE_SECRET_ACCESS_KEY'),
    bucket: read(env, 'FILEBASE_BUCKET'),
  }

  if (!requested) {
    return filebase.accessKeyId && filebase.secretAccessKey && filebase.bucket
      ? createS3UploadProvider({
          id: 'filebase',
          endpoint: 'https://s3.filebase.com',
          region: 'us-east-1',
          bucket: filebase.bucket,
          accessKeyId: filebase.accessKeyId,
          secretAccessKey: filebase.secretAccessKey,
          cidMetadataKey: 'cid',
        })
      : undefined
  }

  if (requested === 'none') {
    return undefined
  }

  if (!UPLOAD_PROVIDER_IDS.includes(requested as UploadProviderId)) {
    console.error(
      `Uploads are off: UPLOAD_PROVIDER must be one of ${UPLOAD_PROVIDER_IDS.join(
        ', '
      )} or none.`
    )
    return undefined
  }

  const requireValues = (
    names: (keyof UploadEnv)[]
  ): Record<string, string> | undefined => {
    const missing = names.filter((name) => !read(env, name))
    if (missing.length) {
      console.error(
        `Uploads are off: UPLOAD_PROVIDER=${requested} requires ${missing.join(
          ', '
        )}.`
      )
      return undefined
    }
    return Object.fromEntries(names.map((name) => [name, read(env, name)!]))
  }

  switch (requested as UploadProviderId) {
    case 'filebase': {
      const values = requireValues([
        'FILEBASE_ACCESS_KEY_ID',
        'FILEBASE_SECRET_ACCESS_KEY',
        'FILEBASE_BUCKET',
      ])
      return (
        values &&
        createS3UploadProvider({
          id: 'filebase',
          endpoint: 'https://s3.filebase.com',
          region: 'us-east-1',
          bucket: values.FILEBASE_BUCKET,
          accessKeyId: values.FILEBASE_ACCESS_KEY_ID,
          secretAccessKey: values.FILEBASE_SECRET_ACCESS_KEY,
          cidMetadataKey: 'cid',
        })
      )
    }
    case 's3': {
      const values = requireValues([
        'UPLOAD_S3_ENDPOINT',
        'UPLOAD_S3_BUCKET',
        'UPLOAD_S3_ACCESS_KEY_ID',
        'UPLOAD_S3_SECRET_ACCESS_KEY',
      ])
      return (
        values &&
        createS3UploadProvider({
          id: 's3',
          endpoint: values.UPLOAD_S3_ENDPOINT.replace(/\/+$/, ''),
          region: read(env, 'UPLOAD_S3_REGION') || 'us-east-1',
          bucket: values.UPLOAD_S3_BUCKET,
          accessKeyId: values.UPLOAD_S3_ACCESS_KEY_ID,
          secretAccessKey: values.UPLOAD_S3_SECRET_ACCESS_KEY,
          cidMetadataKey: read(env, 'UPLOAD_S3_CID_METADATA_KEY') || 'cid',
        })
      )
    }
    case 'pinata': {
      const values = requireValues(['UPLOAD_PINATA_JWT'])
      return (
        values && createPinataUploadProvider({ jwt: values.UPLOAD_PINATA_JWT })
      )
    }
    case 'kubo': {
      const values = requireValues(['UPLOAD_KUBO_API_URL'])
      return (
        values &&
        createKuboUploadProvider({
          apiUrl: values.UPLOAD_KUBO_API_URL,
          authorization: read(env, 'UPLOAD_KUBO_AUTHORIZATION'),
        })
      )
    }
  }
}

/**
 * Whether uploads are configured on this deployment.
 */
export const getUploadStatus = (
  env: UploadEnv = process.env as UploadEnv
): { enabled: boolean } => ({
  enabled: !!resolveUploadProvider(env),
})

/**
 * Get the configured upload provider or throw `UploadsDisabledError`.
 */
export const mustResolveUploadProvider = (
  env: UploadEnv = process.env as UploadEnv
): UploadProvider => {
  const provider = resolveUploadProvider(env)
  if (!provider) {
    throw new UploadsDisabledError()
  }
  return provider
}

/**
 * Upload data to IPFS through the configured provider and return the CID.
 * Throws `UploadsDisabledError` if no storage is configured.
 */
export const uploadToIpfs = async (
  data: Buffer | string,
  path: string,
  contentType?: string,
  provider: UploadProvider = mustResolveUploadProvider()
): Promise<string> => await provider.upload({ data, path, contentType })

/**
 * Map an upload route error to its HTTP status and JSON body. Missing storage
 * is a 503 with code `uploads_disabled`; every other error keeps the 400 status
 * and body the routes have always returned.
 */
export const getUploadErrorResponse = (
  err: unknown
): { status: number; body: Record<string, unknown> } =>
  err instanceof UploadsDisabledError
    ? {
        status: 503,
        body: { error: err.message, code: 'uploads_disabled' },
      }
    : {
        status: 400,
        body: { error: err instanceof Error ? err.message : err },
      }

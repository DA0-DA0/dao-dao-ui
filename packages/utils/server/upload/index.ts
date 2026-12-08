import { resolveUploadProtection } from './protection'
import { mustResolveUploadProvider, resolveUploadProvider } from './provider'
import { UploadEnv, UploadProvider, UploadsDisabledError } from './types'

export * from './auth'
export * from './kubo'
export * from './pinata'
export * from './protection'
export * from './provider'
export * from './rateLimit'
export * from './s3'
export * from './types'

/**
 * Whether uploads are configured on this deployment, and the login they need
 * when `UPLOAD_AUTH` is on. Uploads are reported off when the storage or
 * protection settings are invalid. Rate limits are not reported.
 */
export const getUploadStatus = (
  env: UploadEnv = process.env as UploadEnv
): { enabled: boolean; auth?: { type: 'pfpk'; audience: string } } => {
  if (!resolveUploadProvider(env)) {
    return { enabled: false }
  }
  try {
    const { auth } = resolveUploadProtection(env)
    return auth ? { enabled: true, auth } : { enabled: true }
  } catch (err) {
    if (err instanceof UploadsDisabledError) {
      return { enabled: false }
    }
    throw err
  }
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

/**
 * The login the upload routes require when the deployment sets `UPLOAD_AUTH`:
 * a profile service (PFPK) token issued for `audience`.
 */
export type UploadAuthRequirement = {
  type: 'pfpk'
  audience: string
}

/**
 * Whether file uploads are configured on this deployment, and the login they
 * require, if any.
 */
export type UploadStatus = {
  enabled: boolean
  auth?: UploadAuthRequirement
}

let uploadStatusPromise: Promise<UploadStatus> | undefined

const parseUploadAuth = (auth: unknown): UploadAuthRequirement | undefined =>
  !!auth &&
  typeof auth === 'object' &&
  (auth as any).type === 'pfpk' &&
  typeof (auth as any).audience === 'string' &&
  (auth as any).audience
    ? { type: 'pfpk', audience: (auth as any).audience }
    : undefined

/**
 * Fetch whether file uploads are configured on this deployment from the
 * `/api/uploadStatus` route. The result is cached for the page load. If the
 * status cannot be loaded (for example in Storybook or on a network error),
 * uploads are assumed to be enabled and the result is not cached, so the upload
 * routes still answer with a clear error when storage is missing.
 */
export const fetchUploadStatus = (): Promise<UploadStatus> => {
  if (!uploadStatusPromise) {
    uploadStatusPromise = fetch('/api/uploadStatus')
      .then(async (response) => {
        const body = response.ok ? await response.json() : undefined
        if (typeof body?.enabled !== 'boolean') {
          throw new Error('Invalid upload status response.')
        }
        const auth = parseUploadAuth(body.auth)
        return auth
          ? { enabled: body.enabled, auth }
          : { enabled: body.enabled }
      })
      .catch(() => {
        uploadStatusPromise = undefined
        return { enabled: true }
      })
  }

  return uploadStatusPromise
}

/**
 * Reset the cached upload status. For use in tests.
 */
export const _resetUploadStatus = () => {
  uploadStatusPromise = undefined
}

/**
 * Thrown when an upload needs a wallet login that is not available.
 */
export class UploadLoginRequiredError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UploadLoginRequiredError'
  }
}

/**
 * Get the bearer token for an upload. When `interactive` is false, it must not
 * ask the wallet to sign and throws `UploadLoginRequiredError` instead.
 */
export type UploadAuthorizer = (
  auth: UploadAuthRequirement,
  options: { interactive: boolean }
) => Promise<string>

let uploadAuthorizer: UploadAuthorizer | undefined

/**
 * Register the function that gets an upload login from the connected wallet,
 * or clear it with undefined. The app registers one once at its root.
 */
export const setUploadAuthorizer = (
  authorizer: UploadAuthorizer | undefined
) => {
  uploadAuthorizer = authorizer
}

/**
 * Send a request to an upload route. When the deployment requires a login for
 * uploads, the login token is added as a bearer `Authorization` header;
 * otherwise the request is exactly `fetch(route, init)`.
 *
 * Set `interactive` to false for uploads the user did not start, so the wallet
 * is never asked to sign for them.
 */
export const uploadFetch = async (
  route: string,
  init: RequestInit,
  { interactive = true }: { interactive?: boolean } = {}
): Promise<Response> => {
  const { auth } = await fetchUploadStatus()
  if (!auth) {
    return fetch(route, init)
  }

  if (!uploadAuthorizer) {
    throw new UploadLoginRequiredError('Log in to upload files.')
  }
  const token = await uploadAuthorizer(auth, { interactive })

  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  return fetch(route, { ...init, headers })
}

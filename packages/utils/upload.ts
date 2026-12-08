/**
 * Whether file uploads are configured on this deployment.
 */
export type UploadStatus = {
  enabled: boolean
}

let uploadStatusPromise: Promise<UploadStatus> | undefined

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
        return { enabled: body.enabled }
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

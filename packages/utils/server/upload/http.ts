import { UploadInput } from './types'

/**
 * Build a multipart form with the file under the `file` field.
 */
export const makeFileFormData = ({
  data,
  path,
  contentType,
}: UploadInput): FormData => {
  const form = new FormData()
  const blob = new Blob(
    [typeof data === 'string' ? data : new Uint8Array(data)],
    contentType ? { type: contentType } : undefined
  )
  form.append('file', blob, path.split('/').pop() || path)
  return form
}

/**
 * Parse a JSON response, throwing an error that never includes request
 * credentials or the uploaded data.
 */
export const readJsonResponse = async (
  provider: string,
  response: Response
): Promise<any> => {
  if (!response.ok) {
    throw new Error(`${provider} upload failed with status ${response.status}.`)
  }
  try {
    return await response.json()
  } catch {
    throw new Error(`${provider} upload returned an invalid response.`)
  }
}

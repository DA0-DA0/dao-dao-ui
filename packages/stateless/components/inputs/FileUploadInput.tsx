import { CloudDownloadRounded, CloudUploadRounded } from '@mui/icons-material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { uploadFetch } from '@dao-dao/utils'

import { useUploadAvailability } from '../../hooks/useUploadsEnabled'
import { FileDropInput, FileDropInputProps } from './FileDropInput'

export type FileUploadInputProps = Omit<
  FileDropInputProps,
  'onSelect' | 'loading' | 'disabled' | 'disabledText' | 'onDisabledClick'
> & {
  onChange: (url: string, file: File) => void | Promise<void>
  onError?: (error: unknown) => void
}

export const FileUploadInput = ({
  onChange,
  onError,
  ...props
}: FileUploadInputProps) => {
  const { t } = useTranslation()
  const availability = useUploadAvailability()
  const [uploading, setUploading] = useState(false)

  const uploadFile = async (file: File) => {
    setUploading(true)

    try {
      const form = new FormData()
      form.append('file', file)

      // Next.js API route.
      const response = await uploadFetch('/api/uploadFile', {
        method: 'POST',
        body: form,
      })

      if (!response.ok) {
        const fallback = `Failed to upload file. Status: ${response.status} ${response.statusText}`
        throw new Error(
          (await response.json().catch(() => ({ error: fallback })))?.error ||
            fallback
        )
      }

      const { cid } = await response.json()
      if (!cid) {
        throw new Error('Failed to upload file')
      }

      onChange(`ipfs://${cid}`, file)
    } catch (err) {
      console.error(err)
      onError?.(err)
    } finally {
      setUploading(false)
    }
  }

  return (
    <FileDropInput
      Icon={CloudUploadRounded}
      IconHover={CloudDownloadRounded}
      disabled={availability.state !== 'available'}
      disabledText={
        availability.state === 'loginRequired'
          ? t('info.logInToUpload')
          : t('info.uploadsDisabled')
      }
      loading={uploading}
      onDisabledClick={
        availability.state === 'loginRequired' ? availability.logIn : undefined
      }
      onSelect={uploadFile}
      {...props}
    />
  )
}

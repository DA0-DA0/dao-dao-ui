import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { UploadAvailability } from '../../hooks/useUploadsEnabled'

export type UploadUnavailableNoticeProps = {
  /**
   * From `useUploadAvailability`.
   */
  availability: UploadAvailability
  className?: string
}

/**
 * Explains why an upload button is disabled: storage is not configured, or the
 * user must log in first, in which case the text logs in when clicked. Renders
 * nothing when uploads are available.
 */
export const UploadUnavailableNotice = ({
  availability,
  className,
}: UploadUnavailableNoticeProps) => {
  const { t } = useTranslation()

  if (availability.state === 'disabled') {
    return (
      <p className={clsx('caption-text', className)}>
        {t('info.uploadsDisabled')}
      </p>
    )
  }

  if (availability.state === 'loginRequired') {
    return availability.logIn ? (
      <button
        className={clsx(
          'caption-text underline transition-opacity hover:opacity-80 active:opacity-70',
          className
        )}
        onClick={availability.logIn}
        type="button"
      >
        {t('info.logInToUpload')}
      </button>
    ) : (
      <p className={clsx('caption-text', className)}>
        {t('info.logInToUpload')}
      </p>
    )
  }

  return null
}

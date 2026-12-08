import { useEffect, useState } from 'react'

import { UploadStatus, fetchUploadStatus } from '@dao-dao/utils'

/**
 * Load the upload status of this deployment. Uploads count as enabled with no
 * login required until it loads, so inputs behave as before while it loads.
 */
export const useUploadStatus = (): UploadStatus => {
  const [status, setStatus] = useState<UploadStatus>({ enabled: true })

  useEffect(() => {
    let mounted = true
    fetchUploadStatus().then((status) => {
      if (mounted) {
        setStatus(status)
      }
    })
    return () => {
      mounted = false
    }
  }, [])

  return status
}

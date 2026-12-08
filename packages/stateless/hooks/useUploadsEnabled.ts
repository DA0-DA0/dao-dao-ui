import { useEffect, useState } from 'react'

import { fetchUploadStatus } from '@dao-dao/utils'

/**
 * Whether file uploads are configured on this deployment. Returns true until
 * the status says otherwise, so inputs behave as before while it loads.
 */
export const useUploadsEnabled = (): boolean => {
  const [enabled, setEnabled] = useState(true)

  useEffect(() => {
    let mounted = true
    fetchUploadStatus().then(({ enabled }) => {
      if (mounted) {
        setEnabled(enabled)
      }
    })
    return () => {
      mounted = false
    }
  }, [])

  return enabled
}

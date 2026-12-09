import { UploadStatus } from '@dao-dao/utils'

import {
  UploadLoginContextValue,
  useUploadLoginContext,
} from '../contexts/UploadLogin'
import { useUploadStatus } from './useUploadStatus'

/**
 * Whether file uploads are configured on this deployment. Returns true until
 * the status says otherwise, so inputs behave as before while it loads.
 */
export const useUploadsEnabled = (): boolean => useUploadStatus().enabled

/**
 * Whether the user can upload files right now:
 *
 * - `disabled`: storage is not configured on this deployment.
 * - `loginRequired`: the deployment requires a login for uploads
 *   (`UPLOAD_AUTH`) and the user is not logged in. `logIn` starts logging in,
 *   if possible.
 * - `available`: uploads can be attempted.
 */
export type UploadAvailability =
  | { state: 'disabled' }
  | { state: 'loginRequired'; logIn?: () => void }
  | { state: 'available' }

/**
 * Combine the deployment's upload status with the user's login state.
 */
export const getUploadAvailability = (
  { enabled, auth }: UploadStatus,
  { loggedIn, logIn }: UploadLoginContextValue
): UploadAvailability =>
  !enabled
    ? { state: 'disabled' }
    : auth && !loggedIn
      ? { state: 'loginRequired', logIn }
      : { state: 'available' }

/**
 * Whether the user can upload files right now. The login state comes from
 * `UploadLoginContext`, which the app provides from the wallet.
 */
export const useUploadAvailability = (): UploadAvailability =>
  getUploadAvailability(useUploadStatus(), useUploadLoginContext())

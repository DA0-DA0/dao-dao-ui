import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import {
  PFPK_ENABLED,
  UploadLoginRequiredError,
  setUploadAuthorizer,
} from '@dao-dao/utils'

import { usePfpkClient } from './usePfpkClient'

/**
 * Register how upload requests get a wallet login when the deployment requires
 * one (`UPLOAD_AUTH=pfpk`). Mount once at the app root. The login is a profile
 * service token for this site, created through an existing profile login when
 * there is one, or with one login signature otherwise.
 *
 * When the deployment does not require a login, the registered function is
 * never called.
 */
export const useUploadAuthorizer = (): void => {
  const { t } = useTranslation()
  // No chain ID: the login belongs to the app-level wallet chain, so it is the
  // same whichever DAO is open. The account is not needed here.
  const { isWalletConnected, pfpkClient } = usePfpkClient({
    loadAccount: false,
  })

  useEffect(() => {
    if (!PFPK_ENABLED) {
      return
    }

    setUploadAuthorizer(async ({ audience }, { interactive }) => {
      if (!isWalletConnected) {
        throw new UploadLoginRequiredError(t('error.logInToContinue'))
      }

      if (interactive) {
        return await pfpkClient.findOrCreateToken({ audience })
      }

      const token = await pfpkClient.findOrCreateTokenSilently({ audience })
      if (!token) {
        throw new UploadLoginRequiredError(t('error.logInToContinue'))
      }
      return token
    })

    return () => setUploadAuthorizer(undefined)
  }, [isWalletConnected, pfpkClient, t])
}

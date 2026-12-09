import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { UploadLoginContextValue } from '@dao-dao/stateless'
import {
  PFPK_ENABLED,
  UploadLoginRequiredError,
  setUploadAuthorizer,
} from '@dao-dao/utils'

import { usePfpkClient } from './usePfpkClient'
import { useWallet } from './useWallet'

/**
 * Register how upload requests get a wallet login when the deployment requires
 * one (`UPLOAD_AUTH=pfpk`). Mount once at the app root. The login is a profile
 * service token for this site, created through an existing profile login when
 * there is one, or with one login signature otherwise.
 *
 * When the deployment does not require a login, the registered function is
 * never called.
 *
 * Returns the login state for `UploadLoginContext`, so upload inputs can ask
 * the user to log in before they pick a file.
 */
export const useUploadAuthorizer = (): UploadLoginContextValue => {
  const { t } = useTranslation()
  // No chain ID: the login belongs to the app-level wallet chain, so it is the
  // same whichever DAO is open. The account is not needed here.
  const { isWalletConnected, pfpkClient } = usePfpkClient({
    loadAccount: false,
  })
  const { connect } = useWallet()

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

  return useMemo(
    () => ({
      loggedIn: isWalletConnected,
      logIn: () => {
        connect()
      },
    }),
    [connect, isWalletConnected]
  )
}

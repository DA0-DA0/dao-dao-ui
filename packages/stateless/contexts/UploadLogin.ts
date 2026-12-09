import { createContext, useContext } from 'react'

/**
 * Whether the user is logged in for uploads, and how to log in. Only used when
 * the deployment requires a login for uploads (`UPLOAD_AUTH`).
 */
export type UploadLoginContextValue = {
  /**
   * Whether a wallet is connected that can log in for uploads.
   */
  loggedIn: boolean
  /**
   * Start logging in, if possible.
   */
  logIn?: () => void
}

/**
 * Provided by the app with the wallet's login state. Without a provider (for
 * example in Storybook), the user counts as logged in, so inputs behave as
 * before.
 */
export const UploadLoginContext = createContext<UploadLoginContextValue>({
  loggedIn: true,
})

export const useUploadLoginContext = (): UploadLoginContextValue =>
  useContext(UploadLoginContext)

// GNU AFFERO GENERAL PUBLIC LICENSE Version 3. Copyright (C) 2022 DAO DAO Contributors.
// See the "LICENSE" file in the root directory of this package for more copyright information.

import '@dao-dao/stateless/styles/index.css'
import '@fontsource/inter/latin.css'
import '@fontsource/jetbrains-mono/latin.css'

import { appWithTranslation } from 'next-i18next'
import PlausibleProvider from 'next-plausible'
import { DefaultSeo } from 'next-seo'
import type { AppProps } from 'next/app'
import { useRouter } from 'next/router'
import { FC, useEffect, useState } from 'react'
import { useRecoilState, useSetRecoilState } from 'recoil'

import {
  activeThemeAtom,
  mountedInBrowserAtom,
  navigatingToHrefAtom,
} from '@dao-dao/state'
import {
  AppContextProvider,
  DappLayout,
  StateProvider,
  WalletProvider,
} from '@dao-dao/stateful'
import {
  PageLoader,
  Theme,
  ThemeProvider,
  ToastNotifications,
} from '@dao-dao/stateless'
import { DaoPageMode } from '@dao-dao/types'
import {
  DEFAULT_SITE_DESCRIPTION,
  PLAUSIBLE_API,
  PLAUSIBLE_DISABLED,
  PLAUSIBLE_DOMAIN,
  PLAUSIBLE_SCRIPT_SRC,
  SITE_IMAGE,
  SITE_TITLE,
  SITE_URL,
  getPlausibleSettings,
} from '@dao-dao/utils'

import nextI18NextConfig from '../next-i18next.config'

const plausibleSettings = getPlausibleSettings({
  // Same check as Sentry: the raw site URL, so previews of DAO DAO's own
  // project keep reporting.
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  domain: PLAUSIBLE_DOMAIN,
  disabled: PLAUSIBLE_DISABLED,
  defaultDomain: 'daodao.zone',
})

const InnerApp = ({ Component, pageProps }: AppProps) => {
  const router = useRouter()

  const setMountedInBrowser = useSetRecoilState(mountedInBrowserAtom)

  const [navigatingToHref, setNavigatingToHref] =
    useRecoilState(navigatingToHrefAtom)

  const [theme, setTheme] = useRecoilState(activeThemeAtom)
  const [themeChangeCount, setThemeChangeCount] = useState(0)

  // Indicate that we are mounted.
  useEffect(() => setMountedInBrowser(true), [setMountedInBrowser])

  // On theme change, update DOM and state.
  useEffect(() => {
    // Ensure correct theme class is set on document.
    Object.values(Theme).forEach((value) =>
      document.documentElement.classList.toggle(value, value === theme)
    )
    // Update theme change count.
    setThemeChangeCount((c) => c + 1)
  }, [theme])

  // On route change, clear navigation loading state.
  useEffect(() => {
    setNavigatingToHref(undefined)
  }, [router.asPath, setNavigatingToHref])

  // Unset navigation loading state after 30 second timeout.
  useEffect(() => {
    const timeout = setTimeout(() => setNavigatingToHref(undefined), 30 * 1000)
    return () => clearTimeout(timeout)
  }, [navigatingToHref, setNavigatingToHref])

  return (
    <PlausibleProvider
      domain={plausibleSettings.domain}
      // Forced off on other deployments without their own domain and when set
      // to none. Otherwise next-plausible only loads the script in production.
      enabled={plausibleSettings.enabled}
      scriptProps={{
        src: PLAUSIBLE_SCRIPT_SRC,
        // @ts-ignore
        'data-api': PLAUSIBLE_API,
      }}
      taggedEvents
      trackOutboundLinks
    >
      <ThemeProvider
        theme={theme}
        themeChangeCount={themeChangeCount}
        updateTheme={setTheme}
      >
        {/* Show loader on fallback page when loading static props. */}
        {router.isFallback ? (
          <PageLoader />
        ) : (
          <WalletProvider>
            {/* AppContextProvider uses wallet context via the inbox. */}
            <AppContextProvider mode={DaoPageMode.Dapp}>
              <DappLayout>
                <Component {...pageProps} />
              </DappLayout>
            </AppContextProvider>
          </WalletProvider>
        )}

        <ToastNotifications />
      </ThemeProvider>
    </PlausibleProvider>
  )
}

const DApp = (props: AppProps) => (
  <>
    <DefaultSeo
      additionalLinkTags={[
        {
          href: '/apple-touch-icon.png',
          rel: 'apple-touch-icon',
          sizes: '180x180',
          type: 'image/png',
        },
        {
          href: '/site.webmanifest',
          rel: 'manifest',
        },
        {
          href: '/yin_yang.png',
          rel: 'icon',
        },
      ]}
      additionalMetaTags={[
        {
          name: 'viewport',
          content:
            'width=device-width, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover',
        },
        {
          name: 'msapplication-TileColor',
          content: '#151617',
        },
        {
          name: 'theme-color',
          content: '#151617',
        },
        {
          name: 'apple-mobile-web-app-title',
          content: SITE_TITLE,
        },
        {
          name: 'apple-mobile-web-app-capable',
          content: 'yes',
        },
        {
          name: 'apple-mobile-web-app-status-bar-style',
          content: 'black-translucent',
        },
      ]}
      description={DEFAULT_SITE_DESCRIPTION}
      openGraph={{
        url: SITE_URL,
        type: 'website',
        title: SITE_TITLE,
        description: DEFAULT_SITE_DESCRIPTION,
        images: SITE_IMAGE ? [{ url: SITE_IMAGE }] : [],
      }}
      title={SITE_TITLE}
      twitter={{
        cardType: 'summary_large_image',
      }}
    />

    <StateProvider dehydratedState={props.pageProps.dehydratedQueryClientState}>
      <InnerApp {...props} />
    </StateProvider>
  </>
)

const App: FC<AppProps> = appWithTranslation(DApp, nextI18NextConfig)
export default App

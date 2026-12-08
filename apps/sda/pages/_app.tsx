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
  DaoPageWrapper,
  DaoPageWrapperProps,
  SdaLayout,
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

const plausibleSettings = getPlausibleSettings({
  // Same check as Sentry: the raw site URL, so previews of DAO DAO's own
  // project keep reporting.
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  domain: PLAUSIBLE_DOMAIN,
  disabled: PLAUSIBLE_DISABLED,
  defaultDomain: 'dao.daodao.zone',
})

const InnerApp = ({
  Component,
  pageProps,
  setIcon,
}: AppProps<DaoPageWrapperProps> & {
  setIcon: (icon: string | undefined) => void
}) => {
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
        ) : // These are not DAO pages.
        router.pathname === '/discord' ||
          router.pathname === '/404' ||
          router.pathname === '/500' ||
          router.pathname === '/_error' ? (
          <WalletProvider>
            {/* AppContextProvider uses wallet context via the inbox. */}
            <AppContextProvider mode={DaoPageMode.Sda}>
              <Component {...pageProps} />
            </AppContextProvider>
          </WalletProvider>
        ) : (
          <WalletProvider>
            {/* AppContextProvider uses wallet context via the inbox. */}
            <AppContextProvider mode={DaoPageMode.Sda}>
              {/* All non-error/discord redirect SDA pages are a DAO page. */}
              <DaoPageWrapper setIcon={setIcon} {...pageProps}>
                {/* SdaLayout needs DaoPageWrapper for navigation tabs. */}
                <SdaLayout>
                  <Component {...pageProps} />
                </SdaLayout>
              </DaoPageWrapper>
            </AppContextProvider>
          </WalletProvider>
        )}

        <ToastNotifications />
      </ThemeProvider>
    </PlausibleProvider>
  )
}

const Sda = (props: AppProps<DaoPageWrapperProps>) => {
  const [icon, setIcon] = useState<string>()

  return (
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
            href: icon || '/yin_yang.png',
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
            content: '#da532c',
          },
          {
            name: 'theme-color',
            content: '#111213',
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

      <StateProvider
        dehydratedState={props.pageProps.dehydratedQueryClientState}
      >
        <InnerApp setIcon={setIcon} {...props} />
      </StateProvider>
    </>
  )
}

const App: FC<AppProps> = appWithTranslation(Sda)
export default App

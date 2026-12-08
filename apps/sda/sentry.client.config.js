// GNU AFFERO GENERAL PUBLIC LICENSE Version 3. Copyright (C) 2022 DAO DAO Contributors.
// See the "LICENSE" file in the root directory of this package for more copyright information.

// This file configures the initialization of Sentry on the browser.
// The config you add here will be used whenever a page is visited.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from '@sentry/nextjs'

import { isSentryEnabled } from '@dao-dao/utils/sentry'

const SENTRY_DSN = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN

Sentry.init({
  dsn:
    SENTRY_DSN ||
    'https://95aedffa073842498f56b78b87162326@o1329776.ingest.sentry.io/4504573184966656',
  // Adjust this value in production, or use tracesSampler for greater control
  tracesSampleRate: 0,

  // Only send errors to Sentry in production builds of DAO DAO's own
  // deployments. Other deployments never report to Sentry.
  enabled: isSentryEnabled({
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    nodeEnv: process.env.NODE_ENV,
  }),

  // Common browser errors we do not care about.
  ignoreErrors: [
    'Non-Error promise rejection captured with value: Timeout',
    'TypeError: NetworkError when attempting to fetch resource.',
    'Error: ResizeObserver loop limit exceeded',
    'TypeError: Failed to fetch',
    'TypeError: NetworkError when attempting to fetch resource.',
    'TypeError: The Internet connection appears to be offline.',
    'TypeError: The request timed out.',
    'TypeError: cancelled',
    'TypeError: Cancelled',
    'hydration',
    'hydrating',
    'The user aborted a request.',
    'Cancel rendering route',
    'Transaction rejected',
    'Failed to load static props',
    "Cannot assign to read only property 'keplr' of object '#<Window>'",
    'out of gas in location',
    'Load failed',
    "'defineProperty' on proxy: trap returned falsish for property 'request'",
    'Keplr not found',
    'No wallet exists',
    'No internet connection',
    'not found in registry',
    // Some wallet extension causes this.
    "Cannot destructure property 'address' of '(intermediate value)' as it is undefined.",
    'No indexer for chain',
    'Error querying indexer',
    'WebSocket connection failed for host: wss://relay.walletconnect.org',
  ],
})

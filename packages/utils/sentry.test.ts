import { realpathSync } from 'fs'
import { join } from 'path'

import { afterEach, describe, expect, test, vi } from 'vitest'

import { isDaoDaoSiteUrl, isSentryEnabled } from './sentry'

const init = vi.hoisted(() => vi.fn())

// Mock the Sentry SDK as each app resolves it (the apps and this package may
// resolve different copies).
const mockSentryForApp = (app: string) => {
  const dir = realpathSync(
    join(__dirname, '../../apps', app, 'node_modules/@sentry/nextjs')
  )
  for (const entry of [
    'esm/index.server.js',
    'esm/index.client.js',
    'cjs/index.server.js',
    'cjs/index.client.js',
  ]) {
    vi.doMock(join(dir, entry), () => ({ init }))
  }
}

// Loading the six config files fresh is slow the first time.
vi.setConfig({ testTimeout: 60_000 })

const DAPP_DSN =
  'https://d341620134d9466ab7ccba7143dd1496@o1329776.ingest.sentry.io/6592048'
const SDA_DSN =
  'https://95aedffa073842498f56b78b87162326@o1329776.ingest.sentry.io/4504573184966656'

const CONFIGS = [
  ['dapp', 'client', DAPP_DSN],
  ['dapp', 'server', DAPP_DSN],
  ['dapp', 'edge', DAPP_DSN],
  ['sda', 'client', SDA_DSN],
  ['sda', 'server', SDA_DSN],
  ['sda', 'edge', SDA_DSN],
] as const

const loadConfig = async (
  app: string,
  kind: string,
  env: Record<string, string>
) => {
  vi.resetModules()
  mockSentryForApp(app)
  init.mockClear()
  vi.stubEnv('SENTRY_DSN', '')
  vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '')
  for (const [name, value] of Object.entries(env)) {
    vi.stubEnv(name, value)
  }
  await import(join(__dirname, '../../apps', app, `sentry.${kind}.config.js`))
  expect(init).toHaveBeenCalledOnce()
  return init.mock.calls[0][0]
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('isDaoDaoSiteUrl', () => {
  test.each([
    'https://daodao.zone',
    'https://dao.daodao.zone',
    'https://testnet.daodao.zone',
    'https://dao.testnet.daodao.zone/',
  ])('%s is DAO DAO', (url) => {
    expect(isDaoDaoSiteUrl(url)).toBe(true)
  })

  test.each([
    undefined,
    '',
    'https://daodao.zone.example.com',
    'https://notdaodao.zone',
    'https://example.org',
    'https://example.org/daodao.zone',
    'daodao.zone',
    'ftp://daodao.zone',
  ])('%s is not DAO DAO', (url) => {
    expect(isDaoDaoSiteUrl(url)).toBe(false)
  })

  test('isSentryEnabled also needs a production build', () => {
    expect(
      isSentryEnabled({ siteUrl: 'https://daodao.zone', nodeEnv: 'production' })
    ).toBe(true)
    expect(
      isSentryEnabled({
        siteUrl: 'https://daodao.zone',
        nodeEnv: 'development',
      })
    ).toBe(false)
  })
})

describe.each(CONFIGS)('apps/%s sentry.%s.config.js', (app, kind, dsn) => {
  test("DAO DAO's site keeps today's DSN and reporting", async () => {
    const options = await loadConfig(app, kind, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SITE_URL:
        app === 'dapp' ? 'https://daodao.zone' : 'https://dao.daodao.zone',
    })
    expect(options.dsn).toBe(dsn)
    expect(options.enabled).toBe(true)
  })

  test('a configured DSN is still used on DAO DAO', async () => {
    const options = await loadConfig(app, kind, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SITE_URL: 'https://testnet.daodao.zone',
      NEXT_PUBLIC_SENTRY_DSN: 'https://key@example.ingest.sentry.io/1',
    })
    expect(options.dsn).toBe('https://key@example.ingest.sentry.io/1')
    expect(options.enabled).toBe(true)
  })

  test.each([
    ['another site', 'https://dao.example.org'],
    ['a look-alike host', 'https://daodao.zone.example.com'],
    ['an unset site URL', ''],
  ])('%s never reports', async (_name, siteUrl) => {
    const options = await loadConfig(app, kind, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SITE_URL: siteUrl,
    })
    expect(options.enabled).toBe(false)
  })
})

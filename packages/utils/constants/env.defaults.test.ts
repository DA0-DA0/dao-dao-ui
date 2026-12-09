import { afterEach, describe, expect, test, vi } from 'vitest'

// Every deployment setting added for self-hosting must default to the value
// that was hardcoded before, so daodao.zone and the SDA are unchanged when none
// of the new variables are set.

const NEW_VARIABLES = [
  'NEXT_PUBLIC_SUPPORTED_CHAIN_IDS',
  'NEXT_PUBLIC_UNSUPPORTED_CHAIN_FALLBACK_URL',
  'NEXT_PUBLIC_CHAIN_ENDPOINTS',
  'NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS',
  'NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE',
  'NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE',
  'NEXT_PUBLIC_INDEXER_URL',
  'NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS',
  'NEXT_PUBLIC_CHAIN_INDEXERS',
  'NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST',
  'NEXT_PUBLIC_WEB_SOCKET_PUSHER_APP_KEY',
  'NEXT_PUBLIC_WEB_SOCKET_PUSHER_PORT',
  'NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID',
  'NEXT_PUBLIC_WEB3AUTH_NETWORK',
  'NEXT_PUBLIC_ALLOWED_IFRAME_PARENT_ORIGINS',
  'NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_MB',
  'NEXT_PUBLIC_PLAUSIBLE_DOMAIN',
  'NEXT_PUBLIC_PLAUSIBLE_SCRIPT_SRC',
  'NEXT_PUBLIC_PLAUSIBLE_API',
  'NEXT_PUBLIC_DAPP_URL',
]

const loadEnv = async (
  mainnet: boolean,
  overrides: Record<string, string> = {}
) => {
  vi.resetModules()
  for (const name of NEW_VARIABLES) {
    vi.stubEnv(name, '')
  }
  vi.stubEnv('NEXT_PUBLIC_MAINNET', mainnet ? 'true' : 'false')
  for (const [name, value] of Object.entries(overrides)) {
    vi.stubEnv(name, value)
  }
  return await import('./env')
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('defaults with no new variables set', () => {
  test('network-independent values equal the previous literals', async () => {
    const env = await loadEnv(true)

    expect(env.IPFS_GATEWAY_TEMPLATE).toBe('https://ipfs.daodao.zone/ipfs/PATH')
    expect(env.IPFS_GATEWAY_HOSTNAME).toBe('ipfs.daodao.zone')
    expect(env.IMAGE_PROXY_TEMPLATE).toBe(
      'https://img-proxy.daodao.zone/?url=URL'
    )
    expect(env.INDEXER_URL).toBe('https://indexer.daodao.zone')
    expect(env.INDEXER_DISABLED_CHAIN_IDS).toEqual([])
    expect(env.CHAIN_INDEXER_OVERRIDES).toEqual({})
    expect(env.WEB_SOCKET_PUSHER_HOST).toBe('ws.indexer.zone')
    expect(env.WEB_SOCKET_PUSHER_HOST_IS_CUSTOM).toBe(false)
    expect(env.WEB_SOCKET_PUSHER_APP_KEY).toBe('daodao')
    expect(env.WEB_SOCKET_PUSHER_PORT).toBe(443)
    expect(env.WALLETCONNECT_PROJECT_ID).toBe(
      '2021db728d55be8401efaf25f4e534cd'
    )
    expect(env.ALLOWED_IFRAME_PARENT_ORIGINS).toEqual([
      'https://daodao.zone',
      'https://dao.daodao.zone',
      'https://app.osmosis.zone',
      'http://localhost:3000',
    ])
    expect(env.UPLOAD_MAX_FILE_SIZE_MB).toBe(3)
    expect(env.PLAUSIBLE_DOMAIN).toBeUndefined()
    expect(env.PLAUSIBLE_DISABLED).toBe(false)
    expect(env.PLAUSIBLE_SCRIPT_SRC).toBe('https://vis.daodao.zone/dao/dao.js')
    expect(env.PLAUSIBLE_API).toBe('https://vis.daodao.zone/dao/event')
    expect(env.SUPPORTED_CHAIN_ID_ALLOWLIST).toBeUndefined()
    expect(env.CHAIN_ENDPOINT_OVERRIDES).toEqual({})
    expect(env.CHAIN_REGISTRY_ENDPOINTS_ENABLED).toBe(true)
  })

  test('mainnet values', async () => {
    const env = await loadEnv(true)
    expect(env.WEB3AUTH_NETWORK).toBe('cyan')
    expect(env.DAPP_URL).toBe('https://daodao.zone')
    expect(env.UNSUPPORTED_CHAIN_FALLBACK_URL).toBe('https://daodao.zone')
  })

  test('testnet values', async () => {
    const env = await loadEnv(false)
    expect(env.WEB3AUTH_NETWORK).toBe('testnet')
    expect(env.DAPP_URL).toBe('https://testnet.daodao.zone')
    expect(env.UNSUPPORTED_CHAIN_FALLBACK_URL).toBe(
      'https://testnet.daodao.zone'
    )
  })
})

describe('overrides', () => {
  test('custom values are used', async () => {
    const env = await loadEnv(true, {
      NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE: 'https://gw.example.org',
      NEXT_PUBLIC_INDEXER_URL: 'https://indexer.example.org/',
      NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS: 'regen-1',
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: 'ws.example.org',
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_APP_KEY: 'mykey',
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_PORT: '6001',
      NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: ' abc123 ',
      NEXT_PUBLIC_WEB3AUTH_NETWORK: 'sapphire_mainnet',
      NEXT_PUBLIC_ALLOWED_IFRAME_PARENT_ORIGINS:
        'https://a.example.org/, https://b.example.org',
      NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_MB: '10',
      NEXT_PUBLIC_PLAUSIBLE_DOMAIN: 'dao.example.org',
      NEXT_PUBLIC_DAPP_URL: 'https://dao.example.org/',
      NEXT_PUBLIC_UNSUPPORTED_CHAIN_FALLBACK_URL: 'none',
    })

    expect(env.IPFS_GATEWAY_TEMPLATE).toBe('https://gw.example.org/ipfs/PATH')
    expect(env.IPFS_GATEWAY_HOSTNAME).toBe('gw.example.org')
    expect(env.INDEXER_URL).toBe('https://indexer.example.org')
    expect(env.INDEXER_DISABLED_CHAIN_IDS).toEqual(['regen-1'])
    expect(env.WEB_SOCKET_PUSHER_HOST).toBe('ws.example.org')
    expect(env.WEB_SOCKET_PUSHER_HOST_IS_CUSTOM).toBe(true)
    expect(env.WEB_SOCKET_PUSHER_APP_KEY).toBe('mykey')
    expect(env.WEB_SOCKET_PUSHER_PORT).toBe(6001)
    expect(env.WALLETCONNECT_PROJECT_ID).toBe('abc123')
    expect(env.WEB3AUTH_NETWORK).toBe('sapphire_mainnet')
    expect(env.ALLOWED_IFRAME_PARENT_ORIGINS).toEqual([
      'https://a.example.org',
      'https://b.example.org',
    ])
    expect(env.UPLOAD_MAX_FILE_SIZE_MB).toBe(10)
    expect(env.PLAUSIBLE_DOMAIN).toBe('dao.example.org')
    expect(env.DAPP_URL).toBe('https://dao.example.org')
    expect(env.UNSUPPORTED_CHAIN_FALLBACK_URL).toBeUndefined()
  })

  test('turning the indexer off also turns the websocket off', async () => {
    const env = await loadEnv(true, { NEXT_PUBLIC_INDEXER_URL: 'none' })
    expect(env.INDEXER_URL).toBeUndefined()
    expect(env.WEB_SOCKET_PUSHER_HOST).toBeUndefined()
  })

  test('the websocket can be turned off alone', async () => {
    const env = await loadEnv(true, {
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: 'none',
    })
    expect(env.INDEXER_URL).toBe('https://indexer.daodao.zone')
    expect(env.WEB_SOCKET_PUSHER_HOST).toBeUndefined()
  })

  test("a websocket host of DAO DAO's own is not custom", async () => {
    // daodao.zone's production configuration.
    const env = await loadEnv(true, {
      NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST: 'ws.daodao.zone',
    })
    expect(env.WEB_SOCKET_PUSHER_HOST).toBe('ws.daodao.zone')
    expect(env.WEB_SOCKET_PUSHER_HOST_IS_CUSTOM).toBe(false)
  })

  test('the image proxy and analytics can be turned off', async () => {
    const env = await loadEnv(true, {
      NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE: 'none',
      NEXT_PUBLIC_PLAUSIBLE_DOMAIN: 'NONE',
    })
    expect(env.IMAGE_PROXY_TEMPLATE).toBeUndefined()
    expect(env.PLAUSIBLE_DISABLED).toBe(true)
  })

  test('Web3Auth is only enabled with a client ID', async () => {
    expect(
      (await loadEnv(true, { NEXT_PUBLIC_WEB3AUTH_CLIENT_ID: '' }))
        .WEB3AUTH_ENABLED
    ).toBe(false)
    expect(
      (await loadEnv(true, { NEXT_PUBLIC_WEB3AUTH_CLIENT_ID: 'none' }))
        .WEB3AUTH_ENABLED
    ).toBe(false)
    expect(
      (await loadEnv(true, { NEXT_PUBLIC_WEB3AUTH_CLIENT_ID: 'BMGcq4' }))
        .WEB3AUTH_ENABLED
    ).toBe(true)
  })
})

describe('invalid values fail at load', () => {
  test.each([
    ['NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE', 'none'],
    ['NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE', 'https://proxy.example.org/'],
    ['NEXT_PUBLIC_INDEXER_URL', 'indexer.example.org'],
    ['NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST', 'wss://ws.example.org'],
    ['NEXT_PUBLIC_WEB_SOCKET_PUSHER_PORT', '0'],
    ['NEXT_PUBLIC_WEB3AUTH_NETWORK', 'sapphire'],
    ['NEXT_PUBLIC_ALLOWED_IFRAME_PARENT_ORIGINS', 'example.org'],
    ['NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_MB', 'abc'],
    ['NEXT_PUBLIC_PLAUSIBLE_SCRIPT_SRC', 'none'],
    ['NEXT_PUBLIC_DAPP_URL', 'none'],
    ['NEXT_PUBLIC_CHAIN_ENDPOINTS', '{bad json'],
    ['NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS', 'false'],
    ['NEXT_PUBLIC_CHAIN_INDEXERS', '{"cosmoshub-4":{"mode":"tx"}}'],
  ])('%s=%s', async (name, value) => {
    await expect(loadEnv(true, { [name]: value })).rejects.toThrow(
      `Invalid ${name}`
    )
  })
})

describe('optional service flags', () => {
  const SERVICES = {
    NEXT_PUBLIC_PFPK_API_BASE: 'https://pfpk.daodao.zone',
    NEXT_PUBLIC_KVPK_API_BASE: 'https://kvpk.daodao.zone',
    NEXT_PUBLIC_INBOX_API_BASE: 'https://inbox.daodao.zone',
    NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY: 'BIB5MGacpO1AsiCW',
    NEXT_PUBLIC_DISCORD_NOTIFIER_API_BASE:
      'https://discord-notifier.daodao.zone',
    NEXT_PUBLIC_RETROACTIVE_COMPENSATION_API_BASE:
      'https://retroactive-compensation.daodao.zone',
    NEXT_PUBLIC_SEARCH_HOST: 'https://search.indexer.zone',
    NEXT_PUBLIC_SEARCH_API_KEY: 'key',
    NEXT_PUBLIC_KADO_API_KEY: 'kado',
    NEXT_PUBLIC_FAST_AVERAGE_COLOR_API_TEMPLATE:
      'https://fac.withoutdoing.com/URL',
  }
  const FLAGS = [
    'PFPK_ENABLED',
    'KVPK_ENABLED',
    'INBOX_ENABLED',
    'WEB_PUSH_ENABLED',
    'DISCORD_NOTIFIER_ENABLED',
    'RETROACTIVE_COMPENSATION_ENABLED',
    'SEARCH_ENABLED',
    'KADO_ENABLED',
    'FAST_AVERAGE_COLOR_ENABLED',
  ] as const

  test('every service is on with the values in .env.mainnet', async () => {
    const env = await loadEnv(true, SERVICES)
    for (const flag of FLAGS) {
      expect(env[flag]).toBe(true)
    }
  })

  test.each(['', 'none'])('every service is off with %j', async (value) => {
    const env = await loadEnv(
      true,
      Object.fromEntries(Object.keys(SERVICES).map((name) => [name, value]))
    )
    for (const flag of FLAGS) {
      expect(env[flag]).toBe(false)
    }
  })

  test('services that use profile tokens are off without PFPK', async () => {
    const env = await loadEnv(true, {
      ...SERVICES,
      NEXT_PUBLIC_PFPK_API_BASE: 'none',
    })
    expect(env.PFPK_ENABLED).toBe(false)
    expect(env.KVPK_ENABLED).toBe(false)
    expect(env.INBOX_ENABLED).toBe(false)
    expect(env.WEB_PUSH_ENABLED).toBe(false)
    expect(env.DISCORD_NOTIFIER_ENABLED).toBe(false)
    expect(env.RETROACTIVE_COMPENSATION_ENABLED).toBe(false)
    // Independent services stay on.
    expect(env.SEARCH_ENABLED).toBe(true)
    expect(env.KADO_ENABLED).toBe(true)
    expect(env.FAST_AVERAGE_COLOR_ENABLED).toBe(true)
  })

  test('search needs both the host and the key', async () => {
    const env = await loadEnv(true, {
      ...SERVICES,
      NEXT_PUBLIC_SEARCH_API_KEY: '',
    })
    expect(env.SEARCH_ENABLED).toBe(false)
  })
})

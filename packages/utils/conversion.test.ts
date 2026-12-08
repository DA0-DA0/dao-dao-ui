import { afterEach, describe, expect, test, vi } from 'vitest'

const CID = 'bafkreihcbb7vqxb3ee52kn5fnsf4rzqtjru5n6q2k4ungbw7k3ljpnhhvm'

const loadConversion = async (env: Record<string, string> = {}) => {
  vi.resetModules()
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value)
  }
  return await import('./conversion')
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('with default settings (unchanged from before configuration)', () => {
  test('transformIpfsUrlToHttpsIfNecessary uses the DAO DAO gateway', async () => {
    const { transformIpfsUrlToHttpsIfNecessary } = await loadConversion()
    expect(transformIpfsUrlToHttpsIfNecessary(`ipfs://${CID}/image.png`)).toBe(
      `https://ipfs.daodao.zone/ipfs/${CID}/image.png`
    )
    expect(
      transformIpfsUrlToHttpsIfNecessary('https://example.com/a.png')
    ).toBe('https://example.com/a.png')
  })

  test('toAccessibleImageUrl matches the previous outputs', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://daodao.zone')
    const { toAccessibleImageUrl } = await loadConversion()

    // ipfs:// URLs.
    expect(toAccessibleImageUrl(`ipfs://${CID}`)).toBe(
      `https://ipfs.daodao.zone/ipfs/${CID}`
    )
    expect(toAccessibleImageUrl(`ipfs://${CID}`, { proxy: true })).toBe(
      `https://ipfs.daodao.zone/ipfs/${CID}`
    )

    // CID subdomain gateways are rewritten to our gateway.
    expect(
      toAccessibleImageUrl(`https://${CID}.ipfs.nftstorage.link/a.png`)
    ).toBe(`https://ipfs.daodao.zone/ipfs/${CID}/a.png`)

    // Stargaze gateways are left alone, including with the proxy.
    expect(
      toAccessibleImageUrl(`https://${CID}.ipfs.stargaze.zone/a.png`, {
        proxy: true,
      })
    ).toBe(`https://${CID}.ipfs.stargaze.zone/a.png`)
    expect(
      toAccessibleImageUrl(`https://ipfs-gw.stargaze-apis.com/ipfs/${CID}`, {
        proxy: true,
      })
    ).toBe(`https://ipfs-gw.stargaze-apis.com/ipfs/${CID}`)

    // Relative URLs.
    expect(toAccessibleImageUrl('/daodao.png')).toBe('/daodao.png')
    expect(toAccessibleImageUrl('/daodao.png', { replaceRelative: true })).toBe(
      'https://daodao.zone/daodao.png'
    )

    // Plain https images are only proxied when asked.
    expect(toAccessibleImageUrl('https://example.com/a.png?x=1')).toBe(
      'https://example.com/a.png?x=1'
    )
    expect(
      toAccessibleImageUrl('https://example.com/a.png?x=1', { proxy: true })
    ).toBe(
      'https://img-proxy.daodao.zone/?url=https%3A%2F%2Fexample.com%2Fa.png%3Fx%3D1'
    )

    // Our own gateway is not proxied.
    expect(
      toAccessibleImageUrl(`https://ipfs.daodao.zone/ipfs/${CID}`, {
        proxy: true,
      })
    ).toBe(`https://ipfs.daodao.zone/ipfs/${CID}`)
  })
})

describe('with a custom gateway and proxy', () => {
  test('uses the configured gateway template', async () => {
    const { transformIpfsUrlToHttpsIfNecessary, toAccessibleImageUrl } =
      await loadConversion({
        NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE: 'https://gw.example.org/ipfs/PATH',
        NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE:
          'https://proxy.example.org/image?src=URL',
      })

    expect(transformIpfsUrlToHttpsIfNecessary(`ipfs://${CID}/x.json`)).toBe(
      `https://gw.example.org/ipfs/${CID}/x.json`
    )
    expect(toAccessibleImageUrl(`https://${CID}.ipfs.dweb.link/a.png`)).toBe(
      `https://gw.example.org/ipfs/${CID}/a.png`
    )
    // The configured gateway is not proxied, but the old DAO DAO one is.
    expect(
      toAccessibleImageUrl(`https://gw.example.org/ipfs/${CID}`, {
        proxy: true,
      })
    ).toBe(`https://gw.example.org/ipfs/${CID}`)
    expect(
      toAccessibleImageUrl('https://example.com/a.png', { proxy: true })
    ).toBe(
      'https://proxy.example.org/image?src=https%3A%2F%2Fexample.com%2Fa.png'
    )
  })

  test('accepts a gateway base URL with a trailing slash', async () => {
    const { transformIpfsUrlToHttpsIfNecessary } = await loadConversion({
      NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE: 'https://gw.example.org/',
    })
    expect(transformIpfsUrlToHttpsIfNecessary(`ipfs://${CID}`)).toBe(
      `https://gw.example.org/ipfs/${CID}`
    )
  })

  test('loads images directly when the proxy is off', async () => {
    const { toAccessibleImageUrl } = await loadConversion({
      NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE: 'none',
    })
    expect(
      toAccessibleImageUrl('https://example.com/a.png', { proxy: true })
    ).toBe('https://example.com/a.png')
    // IPFS still goes through the gateway.
    expect(toAccessibleImageUrl(`ipfs://${CID}`, { proxy: true })).toBe(
      `https://ipfs.daodao.zone/ipfs/${CID}`
    )
  })
})

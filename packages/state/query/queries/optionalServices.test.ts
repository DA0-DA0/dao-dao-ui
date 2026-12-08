import { afterEach, describe, expect, test, vi } from 'vitest'

// Loading the chain and client modules fresh for each test is slow.
vi.setConfig({ testTimeout: 60_000 })

// With optional services turned off, their data loaders must resolve empty
// values without sending a request.
const SERVICES = [
  'NEXT_PUBLIC_PFPK_API_BASE',
  'NEXT_PUBLIC_KVPK_API_BASE',
  'NEXT_PUBLIC_INBOX_API_BASE',
  'NEXT_PUBLIC_DISCORD_NOTIFIER_API_BASE',
  'NEXT_PUBLIC_SEARCH_HOST',
  'NEXT_PUBLIC_SEARCH_API_KEY',
  'NEXT_PUBLIC_FAST_AVERAGE_COLOR_API_TEMPLATE',
]

const loadWithServicesOff = async (value: string) => {
  vi.resetModules()
  for (const name of SERVICES) {
    vi.stubEnv(name, value)
  }
  const fetchMock = vi.fn(async () => new Response('{}'))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe.each(['', 'none'])(
  'with every optional service set to %j',
  (value) => {
    test('profiles resolve empty without a request', async () => {
      const fetchMock = await loadWithServicesOff(value)
      const { fetchPfpkProfileInfo, searchProfilesByNamePrefix } = await import(
        './profile'
      )

      const profile = await fetchPfpkProfileInfo({ bech32Hash: 'abc123' })
      expect(profile.uuid).toBeFalsy()
      await expect(
        searchProfilesByNamePrefix({ chainId: 'juno-1', namePrefix: 'noah' })
      ).resolves.toEqual([])
      expect(fetchMock).not.toHaveBeenCalled()
    })

    test('key-value lists resolve empty and writes fail clearly', async () => {
      const fetchMock = await loadWithServicesOff(value)
      const { FollowingDaosKvpkClient } = await import('@dao-dao/utils')
      const { QueryClient } = await import('@tanstack/react-query')

      const client = new FollowingDaosKvpkClient({
        queryClient: new QueryClient(),
      })
      await expect(client.listFollowingDaos({ uuid: 'uuid' })).resolves.toEqual(
        []
      )
      await expect(client.get({ uuid: 'uuid', key: 'k' })).resolves.toEqual({
        key: expect.any(String),
        value: null,
      })
      await expect(client.set({ key: 'k', value: 1 })).rejects.toThrow(
        'Key-value storage is not configured on this deployment.'
      )
      expect(fetchMock).not.toHaveBeenCalled()
    })

    test('search throws the no-indexer error without a request', async () => {
      const fetchMock = await loadWithServicesOff(value)
      const { searchDaos } = await import('../../indexer/search')
      await expect(
        searchDaos({ chainId: 'juno-1', query: 'dao' })
      ).rejects.toThrow('No indexer for chain')
      expect(fetchMock).not.toHaveBeenCalled()
    })
  }
)

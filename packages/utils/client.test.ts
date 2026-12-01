import { expect, test, vi } from 'vitest'

import { ChainClientRouter } from './client'

test('concurrent connects to a chain share one connection', async () => {
  let resolveConnect: (client: { chainId: string }) => void = () => {}
  const handleConnect = vi.fn(
    () =>
      new Promise<{ chainId: string }>((resolve) => {
        resolveConnect = resolve
      })
  )
  const router = new ChainClientRouter({ handleConnect })

  const connects = Array.from({ length: 30 }, () => router.connect('juno-1'))
  expect(handleConnect).toHaveBeenCalledTimes(1)

  const client = { chainId: 'juno-1' }
  resolveConnect(client)
  const clients = await Promise.all(connects)
  expect(clients.every((c) => c === client)).toBe(true)

  // Later calls reuse the connected client.
  expect(await router.connect('juno-1')).toBe(client)
  expect(handleConnect).toHaveBeenCalledTimes(1)
})

test('each chain gets its own connection', async () => {
  const handleConnect = vi.fn(async (chainId: string) => ({ chainId }))
  const router = new ChainClientRouter({ handleConnect })

  const [juno, osmosis] = await Promise.all([
    router.connect('juno-1'),
    router.connect('osmosis-1'),
  ])
  expect(juno.chainId).toBe('juno-1')
  expect(osmosis.chainId).toBe('osmosis-1')
  expect(handleConnect).toHaveBeenCalledTimes(2)
})

test('a failed connect is not cached and the next call connects again', async () => {
  const handleConnect = vi
    .fn<(chainId: string) => Promise<{ chainId: string }>>()
    .mockRejectedValueOnce(new Error('Bad status on response: 429'))
    .mockImplementation(async (chainId) => ({ chainId }))
  const router = new ChainClientRouter({ handleConnect })

  const failed = await Promise.allSettled([
    router.connect('juno-1'),
    router.connect('juno-1'),
  ])
  expect(failed.map(({ status }) => status)).toEqual(['rejected', 'rejected'])
  expect(handleConnect).toHaveBeenCalledTimes(1)

  expect(await router.connect('juno-1')).toEqual({ chainId: 'juno-1' })
  expect(handleConnect).toHaveBeenCalledTimes(2)
})

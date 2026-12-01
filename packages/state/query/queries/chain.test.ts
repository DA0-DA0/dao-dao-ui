import { QueryClient } from '@tanstack/react-query'
import { beforeEach, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getBlock: vi.fn(), status: vi.fn() }))
vi.mock('@dao-dao/utils', async (original) => ({
  ...(await original<typeof import('@dao-dao/utils')>()),
  getCosmWasmClientForChainId: async () => ({ getBlock: mocks.getBlock }),
  getCometClientForChainId: async () => ({ status: mocks.status }),
}))
import { chainQueries } from './chain'

const q = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })
const options = { chainId: 'juno-1', height: 100 }
const status = (earliestBlockHeight?: number) => ({
  syncInfo: { earliestBlockHeight, latestBlockHeight: 1_000 },
})

beforeEach(() => {
  vi.clearAllMocks()
  // An archive node by default.
  mocks.status.mockResolvedValue(status(1))
})

test('blockTimestampSafe resolves the block time', async () => {
  mocks.getBlock.mockResolvedValueOnce({
    header: { time: '2026-12-01T00:00:00Z' },
  })
  expect(await q().fetchQuery(chainQueries.blockTimestampSafe(options))).toBe(
    new Date('2026-12-01T00:00:00Z').getTime()
  )
  expect(mocks.getBlock).toHaveBeenCalledWith(100)
})

test('blockTimestampSafe resolves undefined for a block below the lowest height of a pruned node', async () => {
  mocks.getBlock.mockRejectedValueOnce(
    new Error(
      '{"code":-32603,"message":"Internal error","data":"height 100 is not available, lowest height is 200"}'
    )
  )
  expect(
    await q().fetchQuery(chainQueries.blockTimestampSafe(options))
  ).toBeUndefined()
})

test.each(['Bad status on response: 429', 'Failed to fetch'])(
  'blockTimestampSafe rejects on a transient error: %s',
  async (message) => {
    mocks.getBlock.mockRejectedValueOnce(new Error(message))
    await expect(
      q().fetchQuery(chainQueries.blockTimestampSafe(options))
    ).rejects.toThrow(message)
  }
)

test('blockTimestampSafe skips blocks the node has pruned, checking its status once', async () => {
  mocks.status.mockResolvedValue(status(200))
  const client = q()

  // A page of 30 proposals created before the node's earliest height.
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, index) =>
      client.fetchQuery(
        chainQueries.blockTimestampSafe({
          chainId: 'juno-1',
          height: 100 + index,
        })
      )
    )
  )

  expect(results).toEqual(Array(30).fill(undefined))
  expect(mocks.getBlock).not.toHaveBeenCalled()
  expect(mocks.status).toHaveBeenCalledTimes(1)
})

test('blockTimestampSafe looks up blocks at or above the earliest height', async () => {
  mocks.status.mockResolvedValue(status(200))
  mocks.getBlock.mockResolvedValue({
    header: { time: '2026-12-01T00:00:00Z' },
  })
  const client = q()

  expect(
    await client.fetchQuery(
      chainQueries.blockTimestampSafe({ chainId: 'juno-1', height: 200 })
    )
  ).toBe(new Date('2026-12-01T00:00:00Z').getTime())
  expect(mocks.getBlock).toHaveBeenCalledWith(200)
})

test.each([
  ['the status fails', () => mocks.status.mockRejectedValue(new Error('down'))],
  [
    'the node reports no earliest height',
    () => mocks.status.mockResolvedValue(status(undefined)),
  ],
])('blockTimestampSafe still looks up the block when %s', async (_, setUp) => {
  setUp()
  mocks.getBlock.mockResolvedValue({
    header: { time: '2026-12-01T00:00:00Z' },
  })

  expect(await q().fetchQuery(chainQueries.blockTimestampSafe(options))).toBe(
    new Date('2026-12-01T00:00:00Z').getTime()
  )
  expect(mocks.getBlock).toHaveBeenCalledWith(100)
})

test('blockTimestampSafe does not check the status for the latest block', async () => {
  mocks.getBlock.mockResolvedValue({
    header: { time: '2026-12-01T00:00:00Z' },
  })

  await q().fetchQuery(chainQueries.blockTimestampSafe({ chainId: 'juno-1' }))
  expect(mocks.status).not.toHaveBeenCalled()
  expect(mocks.getBlock).toHaveBeenCalledWith(undefined)
})

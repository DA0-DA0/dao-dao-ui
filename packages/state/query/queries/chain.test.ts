import { QueryClient } from '@tanstack/react-query'
import { beforeEach, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getBlock: vi.fn() }))
vi.mock('@dao-dao/utils', async (original) => ({
  ...(await original<typeof import('@dao-dao/utils')>()),
  getCosmWasmClientForChainId: async () => ({ getBlock: mocks.getBlock }),
}))
import { chainQueries } from './chain'

const q = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })
const options = { chainId: 'juno-1', height: 100 }
beforeEach(() => vi.clearAllMocks())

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

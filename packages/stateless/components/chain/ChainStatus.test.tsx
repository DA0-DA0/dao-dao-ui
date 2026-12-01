import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  withTranslation: () => (component: unknown) => component,
}))
vi.mock('./ChainLabel', () => ({
  ChainLabel: ({ chainId }: { chainId: string }) => <p>{chainId}</p>,
}))

import { ChainStatus } from './ChainStatus'

test('shows the real error when the indexer up status cannot be loaded', () => {
  const html = renderToStaticMarkup(
    <ChainStatus
      chainId="phoenix-1"
      upStatus={{
        loading: false,
        errored: true,
        error: new Error('Error querying indexer up status: 530'),
      }}
    />
  )

  expect(html).toContain('info.errored')
  expect(html).toContain('Error querying indexer up status: 530')
})

test('shows how far behind a reachable indexer is', () => {
  const html = renderToStaticMarkup(
    <ChainStatus
      chainId="phoenix-1"
      upStatus={{
        loading: false,
        errored: false,
        updating: false,
        data: {
          chainId: 'phoenix-1',
          remoteBlock: { height: 110, timeUnixMs: 0, timestamp: '' },
          exportedBlock: {
            height: 100,
            timeUnixMs: 0,
            timestamp: new Date(0).toISOString(),
          },
          caughtUp: false,
        },
      }}
    />
  )

  expect(html).toContain('info.catchingUp')
  expect(html).toContain('info.blocksBehind')
  expect(html).not.toContain('info.errored')
})

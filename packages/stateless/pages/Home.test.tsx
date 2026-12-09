import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'

import { LazyDaoCardProps, LoadingDataWithError } from '@dao-dao/types'
import { CommonError } from '@dao-dao/utils'

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { Home, HomeProps } from './Home'

const render = (searchedDaos: LoadingDataWithError<LazyDaoCardProps[]>) =>
  renderToStaticMarkup(
    <Home
      DaoCard={() => null}
      featuredDaos={{ loading: false, data: [] }}
      openSearch={() => {}}
      search={
        {
          LazyDaoCard: ({ info }: LazyDaoCardProps) => <p>dao {info.name}</p>,
          searchedDaos,
          hasMore: false,
          query: '',
          setQuery: () => {},
          infiniteScrollRef: () => {},
        } as HomeProps['search']
      }
      stats={{
        all: null,
        month: null,
        week: null,
        tvl: null,
        chains: 1,
      }}
    />
  )

test('a chain the search host has no index for shows search is unavailable', () => {
  const html = render({
    loading: false,
    errored: true,
    error: new Error(CommonError.NoSearchForChain),
  })

  expect(html).toContain('info.searchUnavailableForChain')
  expect(html).not.toContain(CommonError.NoSearchForChain)
  expect(html).not.toContain('info.nothingFound')
})

test('other search errors still show the error page', () => {
  const html = render({
    loading: false,
    errored: true,
    error: new Error('Internal error.'),
  })

  expect(html).not.toContain('info.searchUnavailableForChain')
  expect(html).toContain('Internal error.')
})

test('search results show their DAOs', () => {
  const html = render({
    loading: false,
    errored: false,
    data: [
      {
        info: {
          chainId: 'phoenix-1',
          coreAddress: 'terra1dao',
          coreVersion: undefined as any,
          name: 'A DAO',
          description: '',
          imageUrl: '',
        },
      },
    ],
  })

  expect(html).toContain('dao A DAO')
  expect(html).not.toContain('info.searchUnavailableForChain')
})

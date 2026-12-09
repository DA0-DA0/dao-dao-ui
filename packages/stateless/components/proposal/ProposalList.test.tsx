import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'

import { ProposalListProps } from '@dao-dao/types'
import { CommonError } from '@dao-dao/utils'

const buttons = vi.hoisted(
  () => [] as { label: string; onClick?: () => void }[]
)

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}))
// Record each button's label and click handler, since a static render cannot
// be clicked.
vi.mock('../buttons', () => ({
  Button: ({ children, onClick }: any) => {
    buttons.push({ label: String(children), onClick })
    return <button>{children}</button>
  },
}))

import { ProposalList } from './ProposalList'

type Line = { proposalId: string }

const render = (props: Partial<ProposalListProps<Line>> = {}) =>
  renderToStaticMarkup(
    <ProposalList<Line>
      DiscordNotifierConfigureModal={undefined}
      LinkWrapper={({ children }: any) => <a>{children}</a>}
      ProposalLine={({ proposalId }) => <p>proposal {proposalId}</p>}
      canLoadMore={false}
      daoName="DAO"
      daosWithVetoableProposals={[]}
      isMember={false}
      loadMore={() => {}}
      loadingMore={false}
      openProposals={[]}
      sections={[]}
      {...props}
    />
  )

const rateLimitError = new Error('Bad status on response: 429')

beforeEach(() => {
  buttons.length = 0
})

test('an error with no proposals shows the readable message and a retry button', () => {
  const retry = vi.fn()
  const html = render({ error: rateLimitError, retry })

  expect(html).toContain(CommonError.RateLimited)
  expect(html).not.toContain('Bad status on response')

  const retryButton = buttons.find(({ label }) => label === 'button.retry')
  expect(retryButton).toBeDefined()
  retryButton!.onClick!()
  expect(retry).toHaveBeenCalledTimes(1)
})

test('an error with proposals keeps them and shows the message and retry instead of load more', () => {
  const retry = vi.fn()
  const html = render({
    error: rateLimitError,
    retry,
    canLoadMore: true,
    openProposals: [{ proposalId: 'A1' }],
    sections: [{ title: 'History', proposals: [{ proposalId: 'A2' }] }],
  })

  expect(html).toContain('proposal A1')
  expect(html).toContain('proposal A2')
  expect(html).toContain(CommonError.RateLimited)
  expect(buttons.map(({ label }) => label)).toEqual(['button.retry'])

  buttons[0].onClick!()
  expect(retry).toHaveBeenCalledTimes(1)
})

test('without retry, the message is shown with no retry button', () => {
  const html = render({ error: rateLimitError })
  expect(html).toContain(CommonError.RateLimited)
  expect(buttons).toHaveLength(0)
})

test('without an error, load more is shown as before', () => {
  const html = render({
    canLoadMore: true,
    sections: [{ title: 'History', proposals: [{ proposalId: 'A2' }] }],
  })
  expect(html).toContain('proposal A2')
  expect(buttons.map(({ label }) => label)).toEqual(['button.loadMore'])
})

test('search unavailable for the chain shows that instead of an error', () => {
  const html = render({
    error: new Error(CommonError.NoSearchForChain),
    retry: () => {},
    showingSearchResults: true,
  })

  expect(html).toContain('info.searchUnavailableForChain')
  expect(html).not.toContain(CommonError.NoSearchForChain)
  expect(html).not.toContain('info.noProposalsFound')
  expect(buttons).toHaveLength(0)
})

test('other search errors still show the error', () => {
  const html = render({
    error: rateLimitError,
    showingSearchResults: true,
  })

  expect(html).toContain(CommonError.RateLimited)
  expect(html).not.toContain('info.searchUnavailableForChain')
})

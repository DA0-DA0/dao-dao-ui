import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

// Loading the chain config and Meilisearch client fresh for each test is slow.
vi.setConfig({ testTimeout: 60_000 })

// Terra reads from an indexer with transaction search, so search is attempted.
const CHAIN_ID = 'phoenix-1'

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

// What Meilisearch answers for an index it does not have (checked against the
// public search host on 2026-12-09).
const indexNotFound = (uid: string) =>
  jsonResponse(404, {
    message: `Index \`${uid}\` not found.`,
    code: 'index_not_found',
    type: 'invalid_request',
    link: 'https://docs.meilisearch.com/errors#index_not_found',
  })

const searchHits = (hits: unknown[]) =>
  jsonResponse(200, {
    hits,
    query: 'dao',
    processingTimeMs: 1,
    limit: 20,
    offset: 0,
    estimatedTotalHits: hits.length,
  })

const daoHit = {
  id: 'terra1dao',
  block: { height: 1, timeUnixMs: 1 },
  value: { config: { name: 'A DAO' } },
}

const load = async (respond: (url: string) => Response | Promise<Response>) => {
  vi.resetModules()
  // Supported chains are empty when NODE_ENV is 'test', so load the real
  // mainnet chain config.
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('NEXT_PUBLIC_MAINNET', 'true')
  vi.stubEnv('NEXT_PUBLIC_SUPPORTED_CHAIN_IDS', '')
  vi.stubEnv('NEXT_PUBLIC_CHAIN_INDEXERS', '')
  vi.stubEnv('NEXT_PUBLIC_SEARCH_HOST', 'https://search.example.com')
  vi.stubEnv('NEXT_PUBLIC_SEARCH_API_KEY', 'key')
  const search = await import('./search')
  const { CommonError } = await import('@dao-dao/utils')
  // Stub after importing, since loading the modules the first time installs a
  // fetch polyfill over the global.
  const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
    respond(String(input instanceof Request ? input.url : input))
  )
  vi.stubGlobal('fetch', fetchMock)
  return { ...search, CommonError, fetchMock }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('search index missing for the chain', () => {
  test('DAO search throws the no search error and remembers it for a while', async () => {
    const { searchDaos, CommonError, MISSING_SEARCH_INDEX_TTL_MS, fetchMock } =
      await load(() => indexNotFound(`${CHAIN_ID}_daos`))

    await expect(
      searchDaos({ chainId: CHAIN_ID, query: 'dao' })
    ).rejects.toThrow(CommonError.NoSearchForChain)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      `/indexes/${CHAIN_ID}_daos/search`
    )

    // A new query on the same chain does not ask the search host again.
    await expect(
      searchDaos({ chainId: CHAIN_ID, query: 'other' })
    ).rejects.toThrow(CommonError.NoSearchForChain)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Once the remembered result expires, the search host is asked again.
    vi.setSystemTime(Date.now() + MISSING_SEARCH_INDEX_TTL_MS + 1)
    await expect(
      searchDaos({ chainId: CHAIN_ID, query: 'dao' })
    ).rejects.toThrow(CommonError.NoSearchForChain)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test('proposal search throws the no search error', async () => {
    const { searchDaoProposals, CommonError, fetchMock } = await load(() =>
      indexNotFound(`${CHAIN_ID}_proposals`)
    )

    await expect(
      searchDaoProposals({ chainId: CHAIN_ID, query: 'prop', dao: 'terra1dao' })
    ).rejects.toThrow(CommonError.NoSearchForChain)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test('a missing proposal index does not hide DAO search on the chain', async () => {
    const { searchDaos, searchDaoProposals, CommonError } = await load((url) =>
      url.includes('_proposals')
        ? indexNotFound(`${CHAIN_ID}_proposals`)
        : searchHits([daoHit])
    )

    await expect(
      searchDaoProposals({ chainId: CHAIN_ID, query: 'prop' })
    ).rejects.toThrow(CommonError.NoSearchForChain)
    await expect(
      searchDaos({ chainId: CHAIN_ID, query: 'dao' })
    ).resolves.toMatchObject({ hits: [{ chainId: CHAIN_ID, id: 'terra1dao' }] })
  })
})

describe('search index present', () => {
  test('DAO search returns the hits with their chain', async () => {
    const { searchDaos, fetchMock } = await load(() => searchHits([daoHit]))

    const results = await searchDaos({ chainId: CHAIN_ID, query: 'dao' })
    expect(results.hits).toEqual([{ chainId: CHAIN_ID, ...daoHit }])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test('proposal search returns the hits with their chain', async () => {
    const hit = {
      id: 'terra1dao:A1',
      block: { height: 1, timeUnixMs: 1 },
      value: { dao: 'terra1dao', daoProposalId: 'A1' },
    }
    const { searchDaoProposals } = await load(() => searchHits([hit]))

    await expect(
      searchDaoProposals({ chainId: CHAIN_ID, query: 'prop' })
    ).resolves.toEqual([{ chainId: CHAIN_ID, ...hit }])
  })
})

describe('other search errors', () => {
  test('a server error keeps its error and is not remembered', async () => {
    const { searchDaos, CommonError, fetchMock } = await load(() =>
      jsonResponse(500, {
        message: 'Internal error.',
        code: 'internal',
        type: 'internal',
        link: 'https://docs.meilisearch.com/errors#internal',
      })
    )

    const error = await searchDaos({ chainId: CHAIN_ID, query: 'dao' }).catch(
      (err) => err
    )
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('MeiliSearchApiError')
    expect(error.message).not.toBe(CommonError.NoSearchForChain)

    // The next search asks the search host again.
    await expect(
      searchDaos({ chainId: CHAIN_ID, query: 'dao' })
    ).rejects.toThrow('Internal error.')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test('an invalid API key keeps its error', async () => {
    const { searchDaos, CommonError } = await load(() =>
      jsonResponse(403, {
        message: 'The provided API key is invalid.',
        code: 'invalid_api_key',
        type: 'auth',
        link: 'https://docs.meilisearch.com/errors#invalid_api_key',
      })
    )

    const error = await searchDaos({ chainId: CHAIN_ID, query: 'dao' }).catch(
      (err) => err
    )
    expect(error.message).toBe('The provided API key is invalid.')
    expect(error.message).not.toBe(CommonError.NoSearchForChain)
  })

  test('a network failure keeps its error', async () => {
    const { searchDaos, CommonError } = await load(() => {
      throw new TypeError('Failed to fetch')
    })

    const error = await searchDaos({ chainId: CHAIN_ID, query: 'dao' }).catch(
      (err) => err
    )
    expect(error.name).toBe('MeiliSearchCommunicationError')
    expect(error.message).not.toBe(CommonError.NoSearchForChain)
  })
})

describe('retrySearchQuery', () => {
  test('does not retry when search is not available for the chain', async () => {
    const { retrySearchQuery, CommonError } = await load(() => searchHits([]))
    expect(retrySearchQuery(0, new Error(CommonError.NoSearchForChain))).toBe(
      false
    )
  })

  test('retries other errors like the default', async () => {
    const { retrySearchQuery } = await load(() => searchHits([]))
    const error = new Error('Internal error.')
    expect(retrySearchQuery(0, error)).toBe(true)
    expect(retrySearchQuery(2, error)).toBe(true)
    expect(retrySearchQuery(3, error)).toBe(false)
  })
})

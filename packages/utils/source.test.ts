import { afterEach, describe, expect, test, vi } from 'vitest'

import { getSourceCodeLink, isCommitSha } from './source'

const SHA = '0D85B682C1A2B3C4D5E6F708192A3B4C5D6E7F80'

describe('getSourceCodeLink', () => {
  test('links to the commit with a short SHA', () => {
    expect(
      getSourceCodeLink({
        repositoryUrl: 'https://github.com/DA0-DA0/dao-dao-ui',
        commit: SHA,
      })
    ).toEqual({
      href: `https://github.com/DA0-DA0/dao-dao-ui/tree/${SHA.toLowerCase()}`,
      shortCommit: '0d85b68',
    })
  })

  test('falls back to the repository without a usable commit', () => {
    for (const commit of [undefined, null, '', 'unknown', 'abc']) {
      expect(
        getSourceCodeLink({
          repositoryUrl: 'https://github.com/example/fork/',
          commit,
        })
      ).toEqual({ href: 'https://github.com/example/fork' })
    }
  })

  test('isCommitSha', () => {
    expect(isCommitSha('abc1234')).toBe(true)
    expect(isCommitSha(SHA)).toBe(true)
    expect(isCommitSha('abc123')).toBe(false)
    expect(isCommitSha('main')).toBe(false)
  })
})

describe('source settings', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  const load = async (env: Record<string, string>) => {
    vi.resetModules()
    for (const [name, value] of Object.entries(env)) {
      vi.stubEnv(name, value)
    }
    return await import('./constants/env')
  }

  test('default repository and no commit', async () => {
    const env = await load({
      NEXT_PUBLIC_SOURCE_REPOSITORY_URL: '',
      SOURCE_COMMIT_SHA: '',
    })
    expect(env.SOURCE_REPOSITORY_URL).toBe(
      'https://github.com/DA0-DA0/dao-dao-ui'
    )
    expect(env.SOURCE_COMMIT_SHA).toBeUndefined()
  })

  test('configured repository and commit', async () => {
    const env = await load({
      NEXT_PUBLIC_SOURCE_REPOSITORY_URL: 'https://github.com/example/fork/',
      SOURCE_COMMIT_SHA: SHA,
    })
    expect(env.SOURCE_REPOSITORY_URL).toBe('https://github.com/example/fork')
    expect(env.SOURCE_COMMIT_SHA).toBe(SHA)
  })

  test.each(['none', 'github.com/example/fork'])(
    'an invalid repository fails at load: %s',
    async (value) => {
      await expect(
        load({ NEXT_PUBLIC_SOURCE_REPOSITORY_URL: value })
      ).rejects.toThrow('Invalid NEXT_PUBLIC_SOURCE_REPOSITORY_URL')
    }
  )
})

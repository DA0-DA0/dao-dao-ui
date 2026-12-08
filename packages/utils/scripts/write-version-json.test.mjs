import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, test } from 'vitest'

import {
  COMMIT_ENV_VARIABLES,
  resolveBuildMetadata,
  writeVersionJson,
} from './write-version-json.mjs'

const SCRIPT = fileURLToPath(
  new URL('./write-version-json.mjs', import.meta.url)
)
const now = new Date('2026-12-08T20:00:00.000Z')
const noGit = () => undefined

const resolve = (env, readGitCommit = noGit) =>
  resolveBuildMetadata({
    env,
    readGitCommit,
    now,
    version: '1.2.3',
    app: 'dapp',
  })

const tempDirs = []
const makeTempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'version-json-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  tempDirs
    .splice(0)
    .forEach((dir) => rmSync(dir, { recursive: true, force: true }))
})

describe('resolveBuildMetadata', () => {
  test('uses the platform commit variables in priority order', () => {
    const env = Object.fromEntries(
      COMMIT_ENV_VARIABLES.map((name, index) => [name, `sha${index}`])
    )
    COMMIT_ENV_VARIABLES.forEach((name, index) => {
      expect(resolve(env)).toMatchObject({
        commit: `sha${index}`,
        commitSource: name,
      })
      delete env[name]
    })
  })

  test('ignores empty variables', () => {
    expect(
      resolve({ VERCEL_GIT_COMMIT_SHA: ' ', GIT_COMMIT_SHA: 'abc' })
    ).toMatchObject({ commit: 'abc', commitSource: 'GIT_COMMIT_SHA' })
  })

  test('falls back to git', () => {
    expect(resolve({}, () => 'deadbeef\n')).toMatchObject({
      commit: 'deadbeef',
      commitSource: 'git',
    })
  })

  test('records null when no commit is available', () => {
    expect(resolve({})).toEqual({
      app: 'dapp',
      version: '1.2.3',
      commit: null,
      commitSource: null,
      buildTime: '2026-12-08T20:00:00.000Z',
    })
  })

  test('the build time is ISO 8601 in UTC', () => {
    expect(resolve({}).buildTime).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
    )
  })
})

describe('writeVersionJson', () => {
  test('writes the file, creating the folder', () => {
    const outputPath = join(makeTempDir(), 'public', 'version.json')
    writeVersionJson({
      app: 'sda',
      outputPath,
      env: { GIT_COMMIT_SHA: 'abc123' },
    })
    const written = JSON.parse(readFileSync(outputPath, 'utf8'))
    expect(written).toMatchObject({
      app: 'sda',
      commit: 'abc123',
      commitSource: 'GIT_COMMIT_SHA',
    })
    expect(typeof written.version).toBe('string')
  })

  test('the CLI writes the file and never fails', () => {
    const dir = makeTempDir()
    const outputPath = join(dir, 'nested', 'version.json')
    execFileSync(process.execPath, [SCRIPT, 'dapp', outputPath], {
      env: { ...process.env, VERCEL_GIT_COMMIT_SHA: 'vercelsha' },
    })
    expect(JSON.parse(readFileSync(outputPath, 'utf8'))).toMatchObject({
      app: 'dapp',
      commit: 'vercelsha',
    })

    // An unwritable path (a file used as a folder) exits successfully.
    expect(() =>
      execFileSync(
        process.execPath,
        [SCRIPT, 'dapp', join(outputPath, 'version.json')],
        { stdio: 'ignore' }
      )
    ).not.toThrow()

    // Missing arguments exit successfully.
    expect(() =>
      execFileSync(process.execPath, [SCRIPT], { stdio: 'ignore' })
    ).not.toThrow()
  })
})

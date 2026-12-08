import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

import { afterEach, describe, expect, test } from 'vitest'

import {
  COMMIT_ENV_VARIABLES,
  DEFAULT_SOURCE_REPOSITORY_URL,
  fallbackParseEnv,
  loadAppEnv,
  parseEnvContent,
  resolveBuildMetadata,
  resolveRepositoryUrl,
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
      repository: 'https://github.com/DA0-DA0/dao-dao-ui',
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

describe('resolveRepositoryUrl', () => {
  test('defaults to DAO DAO UI', () => {
    expect(DEFAULT_SOURCE_REPOSITORY_URL).toBe(
      'https://github.com/DA0-DA0/dao-dao-ui'
    )
    expect(resolveRepositoryUrl({})).toBe(DEFAULT_SOURCE_REPOSITORY_URL)
    expect(
      resolveRepositoryUrl({ NEXT_PUBLIC_SOURCE_REPOSITORY_URL: ' ' })
    ).toBe(DEFAULT_SOURCE_REPOSITORY_URL)
  })

  test('uses a configured URL without trailing slashes', () => {
    expect(
      resolveRepositoryUrl({
        NEXT_PUBLIC_SOURCE_REPOSITORY_URL: 'https://github.com/example/fork/',
      })
    ).toBe('https://github.com/example/fork')
  })

  test('falls back to the default for an invalid URL', () => {
    expect(
      resolveRepositoryUrl({
        NEXT_PUBLIC_SOURCE_REPOSITORY_URL: 'github.com/example/fork',
      })
    ).toBe(DEFAULT_SOURCE_REPOSITORY_URL)
  })
})

describe('loadAppEnv', () => {
  test('reads env files in Next.js order and lets the environment win', () => {
    const dir = makeTempDir()
    writeFileSync(
      join(dir, '.env'),
      'NEXT_PUBLIC_SOURCE_REPOSITORY_URL=https://a.example\nGIT_COMMIT_SHA=fromenv\n'
    )
    writeFileSync(
      join(dir, '.env.local'),
      'NEXT_PUBLIC_SOURCE_REPOSITORY_URL=https://b.example\n'
    )
    expect(loadAppEnv(dir, {})).toEqual({
      NEXT_PUBLIC_SOURCE_REPOSITORY_URL: 'https://b.example',
      GIT_COMMIT_SHA: 'fromenv',
    })
    expect(loadAppEnv(dir, { GIT_COMMIT_SHA: 'shell' }).GIT_COMMIT_SHA).toBe(
      'shell'
    )
  })

  test('works without env files', () => {
    expect(loadAppEnv(makeTempDir(), { A: '1' })).toEqual({ A: '1' })
  })
})

// Node.js before 20.12 has no util.parseEnv. The script must still load, read
// env files and never fail the build there (Docker images and hosts may run an
// older Node.js than CI).
describe('Node.js without util.parseEnv', () => {
  const SAMPLE = [
    '# comment',
    'NEXT_PUBLIC_MAINNET=true',
    'export EXPORTED=yes',
    'SPACED = padded value  ',
    'INLINE=value # trailing comment',
    'EMPTY=',
    `SINGLE='{"cosmoshub-4":{"rpc":"https://rpc.example.org"}}'`,
    'DOUBLE="line1\\nline2"',
    'BACKTICK=`it\'s "quoted"`',
    'NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE=https://ipfs.io/ipfs/PATH',
    'KEY_WITH_EQUALS=a=b=c',
    'CRLF=windows\r',
    '',
  ].join('\n')

  test('the fallback parser matches util.parseEnv', () => {
    expect(fallbackParseEnv(SAMPLE)).toEqual(parseEnv(SAMPLE))
  })

  test.each(['dapp', 'sda'])(
    'the fallback parser matches util.parseEnv on the %s env files',
    (app) => {
      for (const file of ['.env.mainnet', '.env.testnet', '.env.example']) {
        const content = readFileSync(
          fileURLToPath(
            new URL(`../../../apps/${app}/${file}`, import.meta.url)
          ),
          'utf8'
        )
        expect(fallbackParseEnv(content)).toEqual(parseEnv(content))
      }
    }
  )

  test('parseEnvContent uses the fallback when util.parseEnv is missing', () => {
    expect(parseEnvContent('A="1"\n', undefined)).toEqual({ A: '1' })
  })

  test('loadAppEnv reads env files without util.parseEnv', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, '.env.local'), 'GIT_COMMIT_SHA="abc"\n')
    expect(loadAppEnv(dir, {}, undefined)).toEqual({ GIT_COMMIT_SHA: 'abc' })
  })

  test('the script does not import parseEnv by name', () => {
    // A named import of a missing builtin export throws before any code runs.
    const source = readFileSync(SCRIPT, 'utf8')
    expect(source).not.toMatch(/import\s*\{[^}]*\}\s*from\s*'node:util'/)
  })

  test('the CLI writes the file when util.parseEnv is removed', () => {
    const dir = makeTempDir()
    const preload = join(dir, 'remove-parse-env.cjs')
    writeFileSync(
      preload,
      "const util = require('node:util')\n" +
        'delete util.parseEnv\n' +
        "require('node:module').syncBuiltinESMExports()\n"
    )
    writeFileSync(
      join(dir, '.env.local'),
      'NEXT_PUBLIC_SOURCE_REPOSITORY_URL="https://github.com/example/fork"\n'
    )
    const outputPath = join(dir, 'version.json')
    const env = { ...process.env, GIT_COMMIT_SHA: 'dockersha' }
    COMMIT_ENV_VARIABLES.filter((name) => name !== 'GIT_COMMIT_SHA').forEach(
      (name) => delete env[name]
    )
    execFileSync(
      process.execPath,
      ['--require', preload, SCRIPT, 'dapp', outputPath],
      { cwd: dir, env }
    )
    expect(JSON.parse(readFileSync(outputPath, 'utf8'))).toMatchObject({
      repository: 'https://github.com/example/fork',
      commit: 'dockersha',
      commitSource: 'GIT_COMMIT_SHA',
    })
  })
})

describe('writeVersionJson', () => {
  test('writes the file, creating the folder', () => {
    const outputPath = join(makeTempDir(), 'public', 'version.json')
    writeVersionJson({
      app: 'sda',
      outputPath,
      env: {
        GIT_COMMIT_SHA: 'abc123',
        NEXT_PUBLIC_SOURCE_REPOSITORY_URL: 'https://github.com/example/fork',
      },
    })
    const written = JSON.parse(readFileSync(outputPath, 'utf8'))
    expect(written).toMatchObject({
      app: 'sda',
      repository: 'https://github.com/example/fork',
      commit: 'abc123',
      commitSource: 'GIT_COMMIT_SHA',
    })
    expect(typeof written.version).toBe('string')
  })

  test('the CLI writes the file and never fails', () => {
    const dir = makeTempDir()
    const outputPath = join(dir, 'nested', 'version.json')
    // The CLI reads env files from the working directory (the app folder).
    writeFileSync(
      join(dir, '.env.local'),
      'NEXT_PUBLIC_SOURCE_REPOSITORY_URL=https://github.com/example/fork\n'
    )
    execFileSync(process.execPath, [SCRIPT, 'dapp', outputPath], {
      cwd: dir,
      env: { ...process.env, VERCEL_GIT_COMMIT_SHA: 'vercelsha' },
    })
    expect(JSON.parse(readFileSync(outputPath, 'utf8'))).toMatchObject({
      app: 'dapp',
      repository: 'https://github.com/example/fork',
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

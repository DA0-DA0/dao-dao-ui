import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'

import { describe, expect, test } from 'vitest'

import { UPLOAD_ENV_VARIABLES } from './server/upload'

// Keeps the environment templates and DEPLOYMENT.md in step with the code: the
// templates must list exactly the variables the apps read, and the deployment
// guide must mention each of them.

const ROOT = join(__dirname, '../..')

const SOURCE_ROOTS = [
  'apps/dapp',
  'apps/sda',
  'packages/utils',
  'packages/state',
  'packages/stateful',
  'packages/stateless',
]

// Set by Node.js, CI, the hosting platform or developer tooling, not by an
// operator in the env file. The commit variables are read by the version
// script from the build environment, not from env files; DEPLOYMENT.md covers
// them separately.
const NOT_OPERATOR_SETTINGS = new Set([
  'NODE_ENV',
  'CI',
  'ANALYZE',
  'PERFORMANCE_ENABLED',
  'NEXT_PUBLIC_VERCEL_ENV',
  'NEXT_PUBLIC_VERCEL_URL',
  'SENTRY_AUTH_TOKEN',
  // Sentry only runs on DAO DAO's own deployments, so its DSN is not an
  // operator setting.
  'SENTRY_DSN',
  'NEXT_PUBLIC_SENTRY_DSN',
  // Set by the apps' next.config.js from the generated public/version.json.
  'SOURCE_COMMIT_SHA',
])

// Only the SDA reads these.
const SDA_ONLY = ['NEXT_PUBLIC_SDA_DEFAULT_DAO_ADDRESS', 'NEXT_PUBLIC_DAPP_URL']

const collectSourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return ['node_modules', '.next', 'tests', 'public'].includes(entry.name)
        ? []
        : collectSourceFiles(path)
    }
    return /\.(ts|tsx|js|mjs|cjs)$/.test(entry.name) &&
      !/\.(test|stories)\.[a-z]+$/.test(entry.name)
      ? [path]
      : []
  })

const readEnvNamesFromCode = (): Set<string> => {
  const names = new Set<string>()
  for (const root of SOURCE_ROOTS) {
    for (const file of collectSourceFiles(join(ROOT, root))) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(
        /process\.env\s*\.\s*([A-Z_][A-Z0-9_]*)/g
      )) {
        names.add(match[1])
      }
    }
  }
  // Upload storage settings are read through an env object at request time.
  UPLOAD_ENV_VARIABLES.forEach((name) => names.add(name))
  NOT_OPERATOR_SETTINGS.forEach((name) => names.delete(name))
  return names
}

// Names in a template, whether set or commented out (`# NAME=`).
const readTemplateNames = (path: string): Set<string> =>
  new Set(
    readFileSync(join(ROOT, path), 'utf8')
      .split('\n')
      .flatMap((line) => {
        const match = line.match(/^#?\s?([A-Z_][A-Z0-9_]*)=/)
        return match ? [match[1]] : []
      })
  )

const sorted = (names: Iterable<string>) => [...names].sort()

describe('environment templates', () => {
  const codeNames = readEnvNamesFromCode()
  const dappNames = readTemplateNames('apps/dapp/.env.example')
  const sdaNames = readTemplateNames('apps/sda/.env.example')

  test('the code reads a plausible set of variables', () => {
    expect(codeNames.has('NEXT_PUBLIC_SITE_URL')).toBe(true)
    expect(codeNames.has('NEXT_PUBLIC_SUPPORTED_CHAIN_IDS')).toBe(true)
    expect(codeNames.has('UPLOAD_PROVIDER')).toBe(true)
  })

  test('the SDA template lists exactly the variables the code reads', () => {
    expect(sorted(sdaNames)).toEqual(sorted(codeNames))
  })

  test('the dApp template lists every variable except the SDA-only ones', () => {
    expect(sorted(dappNames)).toEqual(
      sorted([...codeNames].filter((name) => !SDA_ONLY.includes(name)))
    )
  })

  test('DEPLOYMENT.md mentions every variable', () => {
    const guide = readFileSync(join(ROOT, 'DEPLOYMENT.md'), 'utf8')
    const missing = sorted(codeNames).filter(
      (name) => !new RegExp(`\\b${name}\\b`).test(guide)
    )
    expect(missing).toEqual([])
  })
})

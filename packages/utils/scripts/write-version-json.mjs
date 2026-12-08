// Writes build metadata (commit and build time) to a JSON file, served by the
// apps at /version.json. Runs before every build. It never fails the build:
// any problem prints a warning and exits successfully.
//
// Usage: node write-version-json.mjs <app> <output path>
//
// Plain Node.js with built-in modules only, so it runs before dependencies
// are built.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
// Namespace import: `parseEnv` only exists from Node.js 20.12, and a named
// import of a missing export would throw before this script could run.
import * as nodeUtil from 'node:util'

/**
 * Default public source repository, matching NEXT_PUBLIC_SOURCE_REPOSITORY_URL
 * in packages/utils/constants/env.ts.
 */
export const DEFAULT_SOURCE_REPOSITORY_URL =
  'https://github.com/DA0-DA0/dao-dao-ui'

/**
 * Resolve the public source repository URL: NEXT_PUBLIC_SOURCE_REPOSITORY_URL
 * when it is an http(s) URL, otherwise the default. Trailing slashes are
 * removed. (The app's build fails on an invalid value; this script never does.)
 */
export const resolveRepositoryUrl = (env) => {
  const value = env.NEXT_PUBLIC_SOURCE_REPOSITORY_URL?.trim()
  if (!value) {
    return DEFAULT_SOURCE_REPOSITORY_URL
  }
  try {
    const url = new URL(value)
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return value.replace(/\/+$/, '')
    }
  } catch {}
  return DEFAULT_SOURCE_REPOSITORY_URL
}

/**
 * Minimal .env parser used when Node.js has no `util.parseEnv` (before 20.12).
 * Supports `KEY=value`, an optional `export ` prefix, `#` comments, and single,
 * double or backtick quotes (double quotes expand `\n`). Quoted values may span
 * lines.
 */
export const fallbackParseEnv = (content) => {
  const result = {}
  const pattern =
    /^[ \t]*(?:export[ \t]+)?([\w.-]+)[ \t]*=[ \t]*('(?:\\'|[^'])*'|"(?:\\"|[^"])*"|`(?:\\`|[^`])*`|[^#\n]*)?[ \t]*(?:#.*)?$/gm
  const text = content.replace(/\r\n?/g, '\n')
  let match
  while ((match = pattern.exec(text)) !== null) {
    const [, key, rawValue = ''] = match
    let value = rawValue.trim()
    const quote = value[0]
    if (
      value.length >= 2 &&
      (quote === '"' || quote === "'" || quote === '`') &&
      value.endsWith(quote)
    ) {
      value = value.slice(1, -1)
      if (quote === '"') {
        value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r')
      }
    }
    result[key] = value
  }
  return result
}

/**
 * Parse .env file content with Node.js's parser when available, otherwise the
 * fallback above.
 */
export const parseEnvContent = (content, nativeParseEnv = nodeUtil.parseEnv) =>
  typeof nativeParseEnv === 'function'
    ? nativeParseEnv(content)
    : fallbackParseEnv(content)

/**
 * Read the app's env files the way Next.js does for a production build, so
 * values in .env.local reach this script. Values already in the environment
 * win.
 */
export const loadAppEnv = (
  appDir,
  env = process.env,
  nativeParseEnv = nodeUtil.parseEnv
) => {
  const merged = {}
  for (const file of [
    '.env',
    '.env.production',
    '.env.local',
    '.env.production.local',
  ]) {
    const path = join(appDir, file)
    if (existsSync(path)) {
      try {
        Object.assign(
          merged,
          parseEnvContent(readFileSync(path, 'utf8'), nativeParseEnv)
        )
      } catch {}
    }
  }
  return { ...merged, ...env }
}

/**
 * Environment variables that hosting platforms set to the deployed commit, in
 * priority order. `GIT_COMMIT_SHA` is for hosts without one, such as a Docker
 * build without the .git folder.
 */
export const COMMIT_ENV_VARIABLES = [
  'VERCEL_GIT_COMMIT_SHA',
  'GIT_COMMIT_SHA',
  'GITHUB_SHA',
  'CF_PAGES_COMMIT_SHA',
  'RENDER_GIT_COMMIT',
]

/**
 * Read the current commit from git, or undefined if git is unavailable.
 */
export const readGitCommit = () => {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return undefined
  }
}

/**
 * Resolve the build metadata.
 *
 * @param {object} options
 * @param {Record<string, string | undefined>} options.env
 * @param {() => string | undefined} options.readGitCommit
 * @param {Date} options.now
 * @param {string | null} options.version
 * @param {string} options.app
 */
export const resolveBuildMetadata = ({
  env,
  readGitCommit,
  now,
  version,
  app,
}) => {
  let commit = null
  let commitSource = null

  for (const name of COMMIT_ENV_VARIABLES) {
    const value = env[name]?.trim()
    if (value) {
      commit = value
      commitSource = name
      break
    }
  }

  if (!commit) {
    const gitCommit = readGitCommit()?.trim()
    if (gitCommit) {
      commit = gitCommit
      commitSource = 'git'
    }
  }

  return {
    app,
    version,
    repository: resolveRepositoryUrl(env),
    commit,
    commitSource,
    buildTime: now.toISOString(),
  }
}

const readRootVersion = () => {
  try {
    const rootPackageJson = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../package.json'
    )
    return JSON.parse(readFileSync(rootPackageJson, 'utf8')).version ?? null
  } catch {
    return null
  }
}

/**
 * Write the metadata file. Returns the metadata, or undefined on failure.
 */
export const writeVersionJson = ({
  app,
  outputPath,
  env = loadAppEnv(process.cwd()),
}) => {
  try {
    const metadata = resolveBuildMetadata({
      env,
      readGitCommit,
      now: new Date(),
      version: readRootVersion(),
      app,
    })
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, JSON.stringify(metadata, null, 2) + '\n')
    if (!metadata.commit) {
      console.warn(
        `[version.json] No commit found. Set GIT_COMMIT_SHA to record it.`
      )
    }
    return metadata
  } catch (err) {
    console.warn(
      `[version.json] Could not write ${outputPath}: ${
        err instanceof Error ? err.message : err
      }`
    )
    return undefined
  }
}

// Run as a CLI.
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [app, outputPath] = process.argv.slice(2)
  if (!app || !outputPath) {
    console.warn(
      '[version.json] Usage: node write-version-json.mjs <app> <output path>'
    )
  } else {
    writeVersionJson({ app, outputPath: resolve(outputPath) })
  }
  process.exit(0)
}

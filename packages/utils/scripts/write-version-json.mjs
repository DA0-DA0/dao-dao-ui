// Writes build metadata (commit and build time) to a JSON file, served by the
// apps at /version.json. Runs before every build. It never fails the build:
// any problem prints a warning and exits successfully.
//
// Usage: node write-version-json.mjs <app> <output path>
//
// Plain Node.js with built-in modules only, so it runs before dependencies
// are built.

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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
export const writeVersionJson = ({ app, outputPath, env = process.env }) => {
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

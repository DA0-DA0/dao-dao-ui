// Pure helpers that parse deployment settings from environment variables.
//
// Conventions shared by every setting (see DEPLOYMENT.md):
// - Unset or empty means "use the default".
// - The single value `none` (case-insensitive) turns a setting off, where the
//   setting can be turned off.
// - Invalid values throw an `EnvConfigError` naming the variable, so a
//   misconfigured deployment fails to build instead of silently misbehaving.
//
// This file must not import sibling constants so it can be loaded first and
// tested in isolation.

export const ENV_DISABLED = 'none'

export class EnvConfigError extends Error {
  constructor(name: string, reason: string) {
    super(`Invalid ${name}: ${reason}`)
    this.name = 'EnvConfigError'
  }
}

/**
 * Trim a raw environment value. Empty values become undefined.
 */
export const parseEnvString = (raw?: string | null): string | undefined => {
  const value = raw?.trim()
  return value ? value : undefined
}

/**
 * Whether a raw environment value is the `none` keyword.
 */
export const isEnvDisabled = (raw?: string | null): boolean =>
  parseEnvString(raw)?.toLowerCase() === ENV_DISABLED

const removeTrailingSlashes = (value: string) => value.replace(/\/+$/, '')

const parseHttpUrl = (value: string): URL | undefined => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url
      : undefined
  } catch {
    return undefined
  }
}

const DAO_DAO_DOMAINS = ['daodao.zone', 'indexer.zone']

/**
 * Whether a host name is one of DAO DAO's own services: `daodao.zone`,
 * `indexer.zone`, or a subdomain of either.
 */
export const isDaoDaoHost = (hostname: string): boolean => {
  const host = hostname.trim().toLowerCase()
  return (
    !!host &&
    DAO_DAO_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    )
  )
}

/**
 * Parse an http(s) URL. Unset or empty returns the default, `none` returns
 * undefined, and trailing slashes are removed.
 */
export const parseEnvUrl = (
  name: string,
  raw: string | undefined,
  { default: defaultValue }: { default?: string } = {}
): string | undefined => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return defaultValue
  }
  if (isEnvDisabled(value)) {
    return undefined
  }
  if (!parseHttpUrl(value)) {
    throw new EnvConfigError(name, `"${value}" is not an http(s) URL.`)
  }
  return removeTrailingSlashes(value)
}

/**
 * Parse an IPFS gateway template. The value is either a URL containing `PATH`
 * in its path (for example `https://gateway.example.com/ipfs/PATH`) or a
 * gateway base URL (`https://gateway.example.com` or
 * `https://gateway.example.com/ipfs`), which is turned into a template. The
 * gateway cannot be turned off.
 */
export const parseIpfsGatewayTemplate = (
  name: string,
  raw: string | undefined,
  defaultTemplate: string
): string => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return defaultTemplate
  }
  if (isEnvDisabled(value)) {
    throw new EnvConfigError(name, 'the IPFS gateway cannot be turned off.')
  }

  if (value.includes('PATH')) {
    const url = parseHttpUrl(value)
    if (!url) {
      throw new EnvConfigError(name, `"${value}" is not an http(s) URL.`)
    }
    if (url.host.includes('PATH') || !url.pathname.includes('PATH')) {
      throw new EnvConfigError(
        name,
        'the PATH placeholder must be in the URL path, not the host.'
      )
    }
    return value
  }

  if (!parseHttpUrl(value)) {
    throw new EnvConfigError(
      name,
      `"${value}" is neither a URL containing PATH nor an http(s) gateway URL.`
    )
  }
  const base = removeTrailingSlashes(value)
  return base.endsWith('/ipfs') ? `${base}/PATH` : `${base}/ipfs/PATH`
}

/**
 * Parse an http(s) URL template that must contain a placeholder. Unset or
 * empty returns the default, and `none` returns undefined.
 */
export const parseEnvTemplate = (
  name: string,
  raw: string | undefined,
  {
    default: defaultValue,
    placeholder,
  }: { default: string; placeholder: string }
): string | undefined => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return defaultValue
  }
  if (isEnvDisabled(value)) {
    return undefined
  }
  if (!parseHttpUrl(value)) {
    throw new EnvConfigError(name, `"${value}" is not an http(s) URL.`)
  }
  if (!value.includes(placeholder)) {
    throw new EnvConfigError(
      name,
      `"${value}" does not contain the ${placeholder} placeholder.`
    )
  }
  return value
}

/**
 * Parse a list of chain IDs separated by commas and/or whitespace. Returns
 * undefined when the list is unset or empty.
 */
export const parseChainIdList = (raw?: string | null): string[] | undefined => {
  const ids = Array.from(
    new Set(
      (raw ?? '')
        .split(/[\s,]+/)
        .map((id) => id.trim())
        .filter(Boolean)
    )
  )
  return ids.length ? ids : undefined
}

/**
 * Parse a list of strings separated by commas and/or whitespace. Returns
 * undefined when the list is unset or empty.
 */
export const parseEnvList = parseChainIdList

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

export type ChainEndpointOverride = {
  rpc?: string
  rest?: string
  /**
   * RPC endpoints tried, in order, after the preferred RPC for read queries and
   * wallet transactions. Replaces the built-in free fallbacks for the chain;
   * empty drops them.
   */
  rpcFallbacks?: string[]
  /**
   * REST endpoints tried, in order, after the preferred REST endpoint when a
   * Secret Network read query fails. Only valid for Secret Network chains.
   */
  restFallbacks?: string[]
}

/**
 * Most RPC fallbacks per chain: with the preferred RPC they fill the six
 * endpoints `getRpcsForChainId` returns, so none is silently dropped.
 */
export const MAX_RPC_FALLBACKS_PER_CHAIN = 5

/**
 * Most REST fallbacks per chain: with the preferred REST endpoint they fill
 * the six endpoints `getLcdsForChainId` returns, so none is silently dropped.
 */
export const MAX_REST_FALLBACKS_PER_CHAIN = 5

const CHAIN_ENDPOINT_KEYS = [
  'rpc',
  'rest',
  'rpcFallbacks',
  'restFallbacks',
] as const

/**
 * Parse per-chain RPC/REST overrides from a JSON object keyed by chain ID, for
 * example
 * `{"cosmoshub-4":{"rpc":"https://...","rest":"https://...","rpcFallbacks":["https://..."]}}`.
 * `restFallbacks` takes the same form as `rpcFallbacks`. Chain IDs are not
 * validated here.
 */
export const parseChainEndpoints = (
  name: string,
  raw?: string
): Record<string, ChainEndpointOverride> => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return {}
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new EnvConfigError(name, 'the value is not valid JSON.')
  }

  if (!isPlainObject(parsed)) {
    throw new EnvConfigError(
      name,
      'expected a JSON object keyed by chain ID, for example {"cosmoshub-4":{"rpc":"https://...","rest":"https://..."}}.'
    )
  }

  const parseEndpoint = (chainId: string, key: string, endpoint: unknown) => {
    if (typeof endpoint !== 'string' || !parseHttpUrl(endpoint.trim())) {
      throw new EnvConfigError(
        name,
        `the ${key} endpoint for "${chainId}" must be an http(s) URL string.`
      )
    }
    return removeTrailingSlashes(endpoint.trim())
  }

  const result: Record<string, ChainEndpointOverride> = {}
  for (const [chainId, entry] of Object.entries(parsed)) {
    if (!isPlainObject(entry)) {
      throw new EnvConfigError(
        name,
        `the entry for "${chainId}" must be an object with "rpc", "rest", "rpcFallbacks" and/or "restFallbacks".`
      )
    }

    const override: ChainEndpointOverride = {}
    for (const [key, endpoint] of Object.entries(entry)) {
      if (key === 'rpc' || key === 'rest') {
        override[key] = parseEndpoint(chainId, key, endpoint)
      } else if (key === 'rpcFallbacks' || key === 'restFallbacks') {
        if (!Array.isArray(endpoint)) {
          throw new EnvConfigError(
            name,
            `${key} for "${chainId}" must be an array of http(s) URL strings.`
          )
        }
        const fallbacks = Array.from(
          new Set(endpoint.map((e) => parseEndpoint(chainId, key, e)))
        )
        const max =
          key === 'rpcFallbacks'
            ? MAX_RPC_FALLBACKS_PER_CHAIN
            : MAX_REST_FALLBACKS_PER_CHAIN
        if (fallbacks.length > max) {
          throw new EnvConfigError(
            name,
            `${key} for "${chainId}" lists ${fallbacks.length} endpoints; at most ${max} are used.`
          )
        }
        override[key] = fallbacks
      } else {
        throw new EnvConfigError(
          name,
          `unknown key "${key}" for "${chainId}" (only ${CHAIN_ENDPOINT_KEYS.map(
            (k) => `"${k}"`
          ).join(', ')} are allowed).`
        )
      }
    }

    if (
      !override.rpc &&
      !override.rest &&
      !override.rpcFallbacks &&
      !override.restFallbacks
    ) {
      throw new EnvConfigError(
        name,
        `the entry for "${chainId}" must set "rpc", "rest", "rpcFallbacks" and/or "restFallbacks".`
      )
    }

    result[chainId] = override
  }

  return result
}

export type ChainIndexerOverride = {
  /**
   * Indexer mode for the chain. Same values as `SupportedChainIndexerMode`,
   * which this file cannot import.
   */
  mode: 'tx' | 'all'
  /**
   * Base URL of the chain's indexer API, without the chain ID. The app requests
   * `<url>/up` and `<url>/<type>/<address>/<formula>`.
   */
  url: string
}

const CHAIN_INDEXER_MODES = ['tx', 'all'] as const

/**
 * Parse per-chain indexers run by the operator from a JSON object keyed by
 * chain ID, for example
 * `{"cosmoshub-4":{"mode":"tx","url":"https://indexer.example.org"}}`. Both
 * keys are required. Chain IDs are not validated here.
 */
export const parseChainIndexers = (
  name: string,
  raw?: string
): Record<string, ChainIndexerOverride> => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return {}
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new EnvConfigError(name, 'the value is not valid JSON.')
  }

  if (!isPlainObject(parsed)) {
    throw new EnvConfigError(
      name,
      'expected a JSON object keyed by chain ID, for example {"cosmoshub-4":{"mode":"tx","url":"https://..."}}.'
    )
  }

  const result: Record<string, ChainIndexerOverride> = {}
  for (const [chainId, entry] of Object.entries(parsed)) {
    if (!isPlainObject(entry)) {
      throw new EnvConfigError(
        name,
        `the entry for "${chainId}" must be an object with "mode" and "url".`
      )
    }

    const unknownKey = Object.keys(entry).find(
      (key) => key !== 'mode' && key !== 'url'
    )
    if (unknownKey !== undefined) {
      throw new EnvConfigError(
        name,
        `unknown key "${unknownKey}" for "${chainId}" (only "mode" and "url" are allowed).`
      )
    }

    if (typeof entry.mode !== 'string') {
      throw new EnvConfigError(
        name,
        `the entry for "${chainId}" must set "mode" to "tx" or "all".`
      )
    }
    const mode = entry.mode.trim().toLowerCase()
    if (mode === ENV_DISABLED) {
      throw new EnvConfigError(
        name,
        `"none" is not a mode for "${chainId}"; list the chain in NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS to turn its indexer off.`
      )
    }
    if (!(CHAIN_INDEXER_MODES as readonly string[]).includes(mode)) {
      throw new EnvConfigError(
        name,
        `"${entry.mode}" is not a mode for "${chainId}" (use "tx" or "all").`
      )
    }

    if (typeof entry.url !== 'string' || !parseHttpUrl(entry.url.trim())) {
      throw new EnvConfigError(
        name,
        `the url for "${chainId}" must be an http(s) URL string.`
      )
    }

    result[chainId] = {
      mode: mode as ChainIndexerOverride['mode'],
      url: removeTrailingSlashes(entry.url.trim()),
    }
  }

  return result
}

/**
 * Parse a finite number greater than zero.
 */
export const parseEnvPositiveNumber = (
  name: string,
  raw: string | undefined,
  defaultValue: number
): number => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return defaultValue
  }
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) {
    throw new EnvConfigError(name, `"${value}" is not a number above zero.`)
  }
  return number
}

/**
 * Parse a TCP port (integer from 1 to 65535).
 */
export const parseEnvPort = (
  name: string,
  raw: string | undefined,
  defaultValue: number
): number => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return defaultValue
  }
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1 || number > 65535) {
    throw new EnvConfigError(
      name,
      `"${value}" is not a port number from 1 to 65535.`
    )
  }
  return number
}

/**
 * A setting that is on unless set to `none`. Unset or empty returns true,
 * `none` (any case) returns false, and anything else throws.
 */
export const parseEnvSwitch = (name: string, raw?: string | null): boolean => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return true
  }
  if (isEnvDisabled(value)) {
    return false
  }
  throw new EnvConfigError(
    name,
    'the only value is "none"; leave it unset to keep the default.'
  )
}

/**
 * Whether an optional setting is set: non-empty and not `none`.
 */
export const isEnvSet = (raw?: string | null): boolean =>
  parseEnvString(raw) !== undefined && !isEnvDisabled(raw)

/**
 * Whether an optional service URL is set: non-empty, not `none` and a valid
 * http(s) URL.
 */
export const isEnvUrlSet = (raw?: string | null): boolean =>
  isEnvSet(raw) && !!parseHttpUrl(parseEnvString(raw)!)

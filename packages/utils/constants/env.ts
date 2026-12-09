// Constants derived from environment variables.
//
// Every NEXT_PUBLIC_* variable must be read with a literal property access,
// such as process.env.NEXT_PUBLIC_MAINNET, so Next.js inlines it in the browser
// bundle. See DEPLOYMENT.md for what each setting does.

import { isValidUrl } from '../isValidUrl'
import {
  EnvConfigError,
  isDaoDaoHost,
  isEnvDisabled,
  isEnvSet,
  isEnvUrlSet,
  parseChainEndpoints,
  parseChainIdList,
  parseChainIndexers,
  parseEnvList,
  parseEnvPort,
  parseEnvPositiveNumber,
  parseEnvString,
  parseEnvSwitch,
  parseEnvTemplate,
  parseEnvUrl,
  parseIpfsGatewayTemplate,
} from './envParsers'

export const VERCEL_ENV = process.env.NEXT_PUBLIC_VERCEL_ENV

export const SITE_URL =
  // On local dev or production vercel, use manually set domain.
  !VERCEL_ENV || VERCEL_ENV === 'production'
    ? (process.env.NEXT_PUBLIC_SITE_URL as string)
    : // Use vercel deployment URL if on preview or development vercel build.
      `https://${process.env.NEXT_PUBLIC_VERCEL_URL}`

export const LEGACY_URL_PREFIX = process.env
  .NEXT_PUBLIC_LEGACY_URL_PREFIX as string

// True if on mainnet, false if on testnet.
export const MAINNET = process.env.NEXT_PUBLIC_MAINNET === 'true'

// Neutron DAOs.
export const NEUTRON_GOVERNANCE_DAO = MAINNET
  ? 'neutron1suhgf5svhu4usrurvxzlgn54ksxmn8gljarjtxqnapv8kjnp4nrstdxvff'
  : 'neutron1kvxlf27r0h7mzjqgdydqdf76dtlyvwz6u9q8tysfae53ajv8urtq4fdkvy'
export const NEUTRON_SECURITY_SUBDAO = MAINNET
  ? 'neutron1fuyxwxlsgjkfjmxfthq8427dm2am3ya3cwcdr8gls29l7jadtazsuyzwcc'
  : 'neutron1zv35zgj7d6khqxfl3tx95scjljz0rvmkxcsxmggqxrltkm8ystsqvt0qc7'

// https://dashboard.web3auth.io
export const WEB3AUTH_CLIENT_ID = process.env
  .NEXT_PUBLIC_WEB3AUTH_CLIENT_ID as string
// Email and social logins are only offered when a client ID is set.
export const WEB3AUTH_ENABLED = isEnvSet(WEB3AUTH_CLIENT_ID)

/**
 * Web3Auth networks accepted by the bundled Web3Auth SDK. New Web3Auth projects
 * are created on a Sapphire network.
 */
export const WEB3AUTH_NETWORKS = [
  'mainnet',
  'testnet',
  'cyan',
  'aqua',
  'celeste',
  'sapphire_devnet',
  'sapphire_mainnet',
] as const
export type Web3AuthNetwork = (typeof WEB3AUTH_NETWORKS)[number]

const parseWeb3AuthNetwork = (raw: string | undefined): Web3AuthNetwork => {
  const value = parseEnvString(raw)
  if (value === undefined) {
    return MAINNET ? 'cyan' : 'testnet'
  }
  if (!(WEB3AUTH_NETWORKS as readonly string[]).includes(value)) {
    throw new EnvConfigError(
      'NEXT_PUBLIC_WEB3AUTH_NETWORK',
      `"${value}" is not one of ${WEB3AUTH_NETWORKS.join(', ')}.`
    )
  }
  return value as Web3AuthNetwork
}
// The Web3Auth network of the project that owns the client ID.
export const WEB3AUTH_NETWORK = parseWeb3AuthNetwork(
  process.env.NEXT_PUBLIC_WEB3AUTH_NETWORK
)

// WalletConnect (Reown) project ID (https://dashboard.reown.com). The default
// is DAO DAO's project, which only allows DAO DAO's domains, so every other
// deployment must set its own.
export const WALLETCONNECT_PROJECT_ID =
  parseEnvString(process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID) ||
  '2021db728d55be8401efaf25f4e534cd'

// Origins allowed to embed the app in an iframe and use its wallet connection.
// SITE_URL is always added by the wallet provider.
export const ALLOWED_IFRAME_PARENT_ORIGINS = (
  parseEnvList(process.env.NEXT_PUBLIC_ALLOWED_IFRAME_PARENT_ORIGINS) ?? [
    'https://daodao.zone',
    'https://dao.daodao.zone',
    'https://app.osmosis.zone',
    'http://localhost:3000',
  ]
).map((origin) => {
  if (!isValidUrl(origin, ['http:', 'https:'])) {
    throw new EnvConfigError(
      'NEXT_PUBLIC_ALLOWED_IFRAME_PARENT_ORIGINS',
      `"${origin}" is not an http(s) origin.`
    )
  }
  return new URL(origin).origin
})

// IPFS gateway used to load `ipfs://` content. `PATH` is replaced with the CID
// and path.
export const IPFS_GATEWAY_TEMPLATE = parseIpfsGatewayTemplate(
  'NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE',
  process.env.NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE,
  'https://ipfs.daodao.zone/ipfs/PATH'
)
export const IPFS_GATEWAY_HOSTNAME = new URL(
  IPFS_GATEWAY_TEMPLATE.replace('PATH', '')
).hostname

// Image proxy used for non-IPFS images. `URL` is replaced with the URL-encoded
// image address. Undefined when set to `none`, in which case images load
// directly.
export const IMAGE_PROXY_TEMPLATE = parseEnvTemplate(
  'NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE',
  process.env.NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE,
  {
    default: 'https://img-proxy.daodao.zone/?url=URL',
    placeholder: 'URL',
  }
)

// DAO DAO's indexer, addressed as `<INDEXER_URL>/<chainId>` for every chain
// without its own entry in NEXT_PUBLIC_CHAIN_INDEXERS. Undefined when set to
// `none`, which turns it off for those chains so the app queries them directly
// (and turns the websocket off unless the operator runs their own; see below).
export const INDEXER_URL = parseEnvUrl(
  'NEXT_PUBLIC_INDEXER_URL',
  process.env.NEXT_PUBLIC_INDEXER_URL,
  { default: 'https://indexer.daodao.zone' }
)
// Chains whose indexer is turned off, so they are queried directly.
export const INDEXER_DISABLED_CHAIN_IDS =
  parseChainIdList(process.env.NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS) ?? []
// Per-chain indexers run by the operator, which turn a chain's indexer on with
// the given mode and URL. Validated against the chain list in `chains.ts`.
export const CHAIN_INDEXER_OVERRIDES = parseChainIndexers(
  'NEXT_PUBLIC_CHAIN_INDEXERS',
  process.env.NEXT_PUBLIC_CHAIN_INDEXERS
)

// WebSockets API (Pusher protocol). The host is undefined when set to `none`,
// and when DAO DAO's indexer is off unless the operator set their own host and
// runs their own indexer for at least one chain.
const DEFAULT_WEB_SOCKET_PUSHER_HOST = 'ws.indexer.zone'
const webSocketPusherHost =
  parseEnvString(process.env.NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST) ||
  DEFAULT_WEB_SOCKET_PUSHER_HOST
if (!isEnvDisabled(webSocketPusherHost) && webSocketPusherHost.includes('/')) {
  throw new EnvConfigError(
    'NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST',
    `"${webSocketPusherHost}" must be a host name without a scheme or path.`
  )
}
// True when the websocket host is the operator's own: set, not `none`, and not
// one of DAO DAO's hosts. It then serves the chains whose indexer the operator
// runs, and DAO DAO's websocket serves the chains read from DAO DAO's indexer
// (see `chainHasWebSocket`).
export const WEB_SOCKET_PUSHER_HOST_IS_CUSTOM =
  !isEnvDisabled(webSocketPusherHost) && !isDaoDaoHost(webSocketPusherHost)
export const WEB_SOCKET_PUSHER_HOST: string | undefined = isEnvDisabled(
  webSocketPusherHost
)
  ? undefined
  : INDEXER_URL ||
      (WEB_SOCKET_PUSHER_HOST_IS_CUSTOM &&
        Object.keys(CHAIN_INDEXER_OVERRIDES).length > 0)
    ? webSocketPusherHost
    : undefined
export const WEB_SOCKET_PUSHER_APP_KEY =
  parseEnvString(process.env.NEXT_PUBLIC_WEB_SOCKET_PUSHER_APP_KEY) || 'daodao'
export const WEB_SOCKET_PUSHER_PORT = parseEnvPort(
  'NEXT_PUBLIC_WEB_SOCKET_PUSHER_PORT',
  process.env.NEXT_PUBLIC_WEB_SOCKET_PUSHER_PORT,
  443
)

// Chain allowlist. When set, the deployment only lists, routes to and offers
// creation on these chains. Validated against the chain list in `chains.ts`.
export const SUPPORTED_CHAIN_ID_ALLOWLIST = parseChainIdList(
  process.env.NEXT_PUBLIC_SUPPORTED_CHAIN_IDS
)
// Where the not-supported page links to for chains outside the allowlist.
// Undefined when set to `none`.
export const UNSUPPORTED_CHAIN_FALLBACK_URL = parseEnvUrl(
  'NEXT_PUBLIC_UNSUPPORTED_CHAIN_FALLBACK_URL',
  process.env.NEXT_PUBLIC_UNSUPPORTED_CHAIN_FALLBACK_URL,
  { default: MAINNET ? 'https://daodao.zone' : 'https://testnet.daodao.zone' }
)

// Per-chain RPC/REST overrides, merged over the defaults in `chains.ts`.
export const CHAIN_ENDPOINT_OVERRIDES = parseChainEndpoints(
  'NEXT_PUBLIC_CHAIN_ENDPOINTS',
  process.env.NEXT_PUBLIC_CHAIN_ENDPOINTS
)

// Whether cosmos.directory and the chain registry's public endpoints follow the
// configured ones (see `getRpcsForChainId`). False when the deployment set
// NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS=none to use only configured nodes.
export const CHAIN_REGISTRY_ENDPOINTS_ENABLED = parseEnvSwitch(
  'NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS',
  process.env.NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS
)

// Per-file upload limit in megabytes, used by the upload routes and by the
// browser's image compression.
export const UPLOAD_MAX_FILE_SIZE_MB = parseEnvPositiveNumber(
  'NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_MB',
  process.env.NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_MB,
  3
)

// Parse a URL setting that cannot be turned off.
const parseRequiredEnvUrl = (
  name: string,
  raw: string | undefined,
  defaultValue: string
): string => {
  if (isEnvDisabled(raw)) {
    throw new EnvConfigError(name, 'this setting cannot be turned off.')
  }
  return parseEnvUrl(name, raw, { default: defaultValue }) ?? defaultValue
}

// Plausible analytics. Each app supplies its own default domain; `none` turns
// analytics off.
export const PLAUSIBLE_DOMAIN = parseEnvString(
  process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN
)
export const PLAUSIBLE_DISABLED = isEnvDisabled(PLAUSIBLE_DOMAIN)
export const PLAUSIBLE_SCRIPT_SRC = parseRequiredEnvUrl(
  'NEXT_PUBLIC_PLAUSIBLE_SCRIPT_SRC',
  process.env.NEXT_PUBLIC_PLAUSIBLE_SCRIPT_SRC,
  'https://vis.daodao.zone/dao/dao.js'
)
export const PLAUSIBLE_API = parseRequiredEnvUrl(
  'NEXT_PUBLIC_PLAUSIBLE_API',
  process.env.NEXT_PUBLIC_PLAUSIBLE_API,
  'https://vis.daodao.zone/dao/event'
)

// Public source code repository of this deployment, linked from the footer
// together with the commit the site was built from. Forks with changes must
// point this at their own public source (AGPL).
export const SOURCE_REPOSITORY_URL = parseRequiredEnvUrl(
  'NEXT_PUBLIC_SOURCE_REPOSITORY_URL',
  process.env.NEXT_PUBLIC_SOURCE_REPOSITORY_URL,
  'https://github.com/DA0-DA0/dao-dao-ui'
)
// The commit this site was built from. The apps' next.config.js sets it from
// the generated public/version.json, so it matches /version.json. Empty when
// unknown.
export const SOURCE_COMMIT_SHA = process.env.SOURCE_COMMIT_SHA || undefined

// The DAO DAO app the SDA links to.
export const DAPP_URL = parseRequiredEnvUrl(
  'NEXT_PUBLIC_DAPP_URL',
  process.env.NEXT_PUBLIC_DAPP_URL,
  MAINNET ? 'https://daodao.zone' : 'https://testnet.daodao.zone'
)

export const CI = process.env.CI === 'true'

// Stargaze
export const STARGAZE_GQL_INDEXER_URI = process.env
  .NEXT_PUBLIC_STARGAZE_GQL_INDEXER_URI as string
export const STARGAZE_URL_BASE = process.env
  .NEXT_PUBLIC_STARGAZE_URL_BASE as string
export const STARGAZE_NAMES_CONTRACT = process.env
  .NEXT_PUBLIC_STARGAZE_NAMES_CONTRACT as string

// Wallet profiles
export const PFPK_API_BASE = process.env.NEXT_PUBLIC_PFPK_API_BASE as string
export const PFPK_API_HOSTNAME = isValidUrl(PFPK_API_BASE)
  ? new URL(PFPK_API_BASE).hostname
  : ''

// Search
export const SEARCH_HOST = process.env.NEXT_PUBLIC_SEARCH_HOST as string
export const SEARCH_API_KEY = process.env.NEXT_PUBLIC_SEARCH_API_KEY as string

export const FAST_AVERAGE_COLOR_API_TEMPLATE = process.env
  .NEXT_PUBLIC_FAST_AVERAGE_COLOR_API_TEMPLATE as string

// Discord notifier (https://github.com/DA0-DA0/discord-notifier-cf-worker)
export const DISCORD_NOTIFIER_API_BASE = process.env
  .NEXT_PUBLIC_DISCORD_NOTIFIER_API_BASE as string

// Inbox API (https://github.com/DA0-DA0/inbox-cf-worker)
export const INBOX_API_BASE = process.env.NEXT_PUBLIC_INBOX_API_BASE as string

// KVPK API (https://github.com/DA0-DA0/kvpk)
export const KVPK_API_BASE = process.env.NEXT_PUBLIC_KVPK_API_BASE as string
export const KVPK_API_HOSTNAME = isValidUrl(KVPK_API_BASE)
  ? new URL(KVPK_API_BASE).hostname
  : ''

// Kado API (https://docs.kado.money)
export const KADO_API_KEY = process.env.NEXT_PUBLIC_KADO_API_KEY as string

// Web Push
export const WEB_PUSH_PUBLIC_KEY = process.env
  .NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY as string

// Retroactive compensation (payroll) module API.
export const RETROACTIVE_COMPENSATION_API_BASE = process.env
  .NEXT_PUBLIC_RETROACTIVE_COMPENSATION_API_BASE as string

// Optional services. Each feature is hidden or turned off, with no request
// sent, when its setting is empty or `none`. KVPK, the inbox, the Discord
// notifier and retroactive compensation authenticate with tokens issued by the
// profile service (PFPK), so they are also off when PFPK is off.
export const PFPK_ENABLED = isEnvUrlSet(PFPK_API_BASE)
export const KVPK_ENABLED = PFPK_ENABLED && isEnvUrlSet(KVPK_API_BASE)
export const INBOX_ENABLED = PFPK_ENABLED && isEnvUrlSet(INBOX_API_BASE)
export const WEB_PUSH_ENABLED = INBOX_ENABLED && isEnvSet(WEB_PUSH_PUBLIC_KEY)
export const DISCORD_NOTIFIER_ENABLED =
  PFPK_ENABLED && isEnvUrlSet(DISCORD_NOTIFIER_API_BASE)
export const RETROACTIVE_COMPENSATION_ENABLED =
  PFPK_ENABLED && isEnvUrlSet(RETROACTIVE_COMPENSATION_API_BASE)
export const SEARCH_ENABLED =
  isEnvUrlSet(SEARCH_HOST) && isEnvSet(SEARCH_API_KEY)
export const KADO_ENABLED = isEnvSet(KADO_API_KEY)
export const FAST_AVERAGE_COLOR_ENABLED = isEnvUrlSet(
  FAST_AVERAGE_COLOR_API_TEMPLATE
)

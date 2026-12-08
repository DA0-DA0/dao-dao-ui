// Error reporting only runs on DAO DAO's own deployments. Every other
// deployment (forks and third-party hosts) sends nothing to Sentry, with no
// setting needed. Used by the apps' sentry.{client,server,edge}.config.js.

/**
 * Whether the site URL belongs to DAO DAO: daodao.zone or one of its
 * subdomains (dao.daodao.zone, testnet.daodao.zone, and so on).
 */
export const isDaoDaoSiteUrl = (siteUrl?: string | null): boolean => {
  if (!siteUrl) {
    return false
  }
  try {
    const { protocol, hostname } = new URL(siteUrl)
    return (
      (protocol === 'https:' || protocol === 'http:') &&
      (hostname === 'daodao.zone' || hostname.endsWith('.daodao.zone'))
    )
  } catch {
    return false
  }
}

/**
 * Whether Sentry is enabled: only in production builds of DAO DAO's own
 * deployments, identified by `NEXT_PUBLIC_SITE_URL`.
 */
export const isSentryEnabled = ({
  siteUrl,
  nodeEnv,
}: {
  siteUrl?: string | null
  nodeEnv?: string
}): boolean => nodeEnv === 'production' && isDaoDaoSiteUrl(siteUrl)

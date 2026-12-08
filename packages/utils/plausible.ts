import { isDaoDaoSiteUrl } from './sentry'

// Analytics reports into DAO DAO's Plausible only from DAO DAO's own
// deployments. Every other deployment (forks and third-party hosts) sends no
// analytics unless its operator sets their own Plausible domain.

export type PlausibleSettings = {
  /**
   * The Plausible site domain to report as.
   */
  domain: string
  /**
   * `false` forces analytics off. `undefined` leaves it to next-plausible,
   * which only loads the script in production builds.
   */
  enabled: false | undefined
}

/**
 * Decide the Plausible provider settings for an app.
 *
 * - `none` (`disabled`) always turns analytics off.
 * - An operator-set domain turns analytics on with that domain.
 * - With no domain set, DAO DAO's own deployments (daodao.zone and its
 *   subdomains, identified by `NEXT_PUBLIC_SITE_URL`) report as the app's
 *   default domain, and every other deployment sends nothing.
 */
export const getPlausibleSettings = ({
  siteUrl,
  domain,
  disabled,
  defaultDomain,
}: {
  siteUrl?: string | null
  domain?: string
  disabled: boolean
  defaultDomain: string
}): PlausibleSettings => {
  if (disabled) {
    return { domain: defaultDomain, enabled: false }
  }
  if (domain) {
    return { domain, enabled: undefined }
  }
  return {
    domain: defaultDomain,
    enabled: isDaoDaoSiteUrl(siteUrl) ? undefined : false,
  }
}

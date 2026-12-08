// GNU AFFERO GENERAL PUBLIC LICENSE Version 3. Copyright (C) 2022 DAO DAO Contributors.
// See the "LICENSE" file in the root directory of this package for more copyright information.

import { GetStaticPaths, GetStaticProps } from 'next'

import { serverSideTranslations } from '@dao-dao/i18n/serverSideTranslations'
import { emptyHomePageStats } from '@dao-dao/state'
import { Home, StatefulHomeProps } from '@dao-dao/stateful'
import { AccountTabId } from '@dao-dao/types'
import {
  MAINNET,
  getDaoInfoForChainId,
  getSupportedChains,
  isChainEnabled,
  makeDependencyTrackedQueryClient,
} from '@dao-dao/utils'

export default Home

// Share query client across static props generators since the data is the same.
const queryClient = makeDependencyTrackedQueryClient()

export const getStaticProps: GetStaticProps<StatefulHomeProps> = async ({
  locale,
  params,
}) => {
  const tabPath =
    params?.tab && Array.isArray(params?.tab) ? params.tab[0] : undefined

  // If defined, try to find matching chain. If found, show chain-only page.
  const selectedChain = tabPath
    ? getSupportedChains().find(({ name }) => name === tabPath)
    : undefined
  const chainId = selectedChain?.chainId

  const chainGovDaos = chainId
    ? selectedChain.noGov
      ? undefined
      : [getDaoInfoForChainId(chainId, [])]
    : // Get chain x/gov DAOs if not on a chain-specific home.
      [
        // Add DAO DAO-supported chains.
        ...getSupportedChains().flatMap(({ chainId, noGov }) =>
          noGov ? [] : chainId
        ),
        // Add some other common chains enabled on this deployment.
        ...(MAINNET
          ? ['akashnet-2', 'secret-4', 'regen-1', 'injective-1'].filter(
              isChainEnabled
            )
          : []),
      ].map((chainId) => getDaoInfoForChainId(chainId, []))

  const i18nProps = await serverSideTranslations(locale, ['translation'])
  const stats = emptyHomePageStats(chainId)

  return {
    props: {
      ...i18nProps,
      // Chain-specific home page.
      ...(chainId && { chainId }),
      // All or chain-specific stats.
      stats,
      // Chain x/gov DAOs.
      ...(chainGovDaos && { chainGovDaos }),
      // Dehydrate query client state with featured DAOs preloaded.
      dehydratedQueryClientState: queryClient.dehydrate(),
    },
    // Revalidate every 6 hours.
    revalidate: 6 * 60 * 60,
  }
}

export const getStaticPaths: GetStaticPaths = () => ({
  paths: [
    // Index page with no tab specified.
    {
      params: {
        tab: [],
      },
    },
    // All tabs.
    ...Object.values(AccountTabId).map((tab) => ({
      params: {
        tab: [tab],
      },
    })),
    // All chains.
    ...getSupportedChains().map(({ name }) => ({
      params: {
        tab: [name],
      },
    })),
  ],
  fallback: false,
})

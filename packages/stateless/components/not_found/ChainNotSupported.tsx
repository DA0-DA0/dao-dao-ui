import { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'

import { PageHeaderProps } from '@dao-dao/types'
import {
  UNSUPPORTED_CHAIN_FALLBACK_URL,
  getDisplayNameForChainId,
} from '@dao-dao/utils'

import { ButtonLink } from '../buttons'
import { ErrorPage } from '../error/ErrorPage'

export type ChainNotSupportedProps = {
  PageHeaderContent: ComponentType<PageHeaderProps>
  /**
   * The chain that is not enabled on this deployment.
   */
  chainId: string
  /**
   * The path of the same page on the DAO DAO app, appended to the configured
   * fallback URL. If undefined, no link to the other deployment is shown.
   */
  fallbackPath?: string
}

/**
 * Shown for a DAO or chain governance page on a chain that is not enabled on
 * this deployment (`NEXT_PUBLIC_SUPPORTED_CHAIN_IDS`).
 */
export const ChainNotSupported = ({
  PageHeaderContent,
  chainId,
  fallbackPath,
}: ChainNotSupportedProps) => {
  const { t } = useTranslation()

  let chainName = chainId
  try {
    chainName = getDisplayNameForChainId(chainId)
  } catch {}

  return (
    <>
      <PageHeaderContent forceCenter title={t('title.chainNotSupported')} />

      <ErrorPage
        error={t('error.chainNotSupportedOnDeployment', { chain: chainName })}
        title={t('title.chainNotSupported')}
      >
        <div className="flex flex-row flex-wrap items-center justify-center gap-2">
          {UNSUPPORTED_CHAIN_FALLBACK_URL && fallbackPath !== undefined && (
            <ButtonLink
              href={UNSUPPORTED_CHAIN_FALLBACK_URL + fallbackPath}
              variant="primary"
            >
              {t('button.openOnDaoDao')}
            </ButtonLink>
          )}

          <ButtonLink href="/" variant="secondary">
            {t('button.returnHome')}
          </ButtonLink>
        </div>
      </ErrorPage>
    </>
  )
}

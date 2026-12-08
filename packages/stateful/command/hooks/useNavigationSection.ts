import { Add, HomeOutlined, NotificationsOutlined } from '@mui/icons-material'
import { useRouter } from 'next/router'
import { useTranslation } from 'react-i18next'

import { CommandModalContextSection } from '@dao-dao/types'
import { INBOX_ENABLED } from '@dao-dao/utils'

import { useWallet } from '../../hooks'

export const useNavigationSection = (): CommandModalContextSection => {
  const { t } = useTranslation()
  const router = useRouter()

  const { isWalletConnected } = useWallet()

  const navigationSection: CommandModalContextSection<{
    href: string
  }> = {
    name: t('title.navigation'),
    onChoose: ({ href }) => router.push(href),
    items: [
      {
        name: t('title.home'),
        Icon: HomeOutlined,
        href: '/',
      },
      // Notifications need the inbox on this deployment.
      ...(isWalletConnected && INBOX_ENABLED
        ? [
            {
              name: t('title.notifications'),
              Icon: NotificationsOutlined,
              href: '/notifications',
            },
          ]
        : []),
      {
        name: t('title.createADAO'),
        Icon: Add,
        href: '/dao/create',
      },
    ],
  }

  return navigationSection
}

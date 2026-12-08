import {
  ChainProvider,
  DaoCreatedModalProps,
  DaoCreatedModal as StatelessDaoCreatedModal,
} from '@dao-dao/stateless'
import { DaoCardProps, DaoSource } from '@dao-dao/types'
import { KVPK_ENABLED } from '@dao-dao/utils'

import { useFollowingDaos } from '../hooks'
import { LinkWrapper } from './LinkWrapper'

export type StatefulDaoCreatedModalProps = Omit<
  DaoCreatedModalProps,
  'itemProps'
> & {
  itemProps: Omit<DaoCreatedModalProps['itemProps'], 'follow' | 'LinkWrapper'>
}

export const DaoCreatedModal = ({
  itemProps,
  ...props
}: StatefulDaoCreatedModalProps) => {
  const { isFollowing, setFollowing, setUnfollowing, updatingFollowing } =
    useFollowingDaos()

  const followedDao: DaoSource = {
    chainId: itemProps.info.chainId,
    coreAddress: itemProps.info.coreAddress,
  }
  // Following needs key-value storage on this deployment.
  const follow: DaoCardProps['follow'] = KVPK_ENABLED
    ? {
        following: isFollowing(followedDao),
        updatingFollowing,
        onFollow: () =>
          isFollowing(followedDao)
            ? setUnfollowing(followedDao)
            : setFollowing(followedDao),
      }
    : { hide: true }

  return (
    <ChainProvider chainId={itemProps.info.chainId}>
      <StatelessDaoCreatedModal
        {...props}
        itemProps={{
          ...itemProps,
          follow,
          LinkWrapper,
        }}
      />
    </ChainProvider>
  )
}

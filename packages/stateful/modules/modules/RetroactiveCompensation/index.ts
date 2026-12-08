import { HistoryOutlined, HistoryRounded } from '@mui/icons-material'

import {
  Module,
  ModuleDisplayLocation,
  ModuleId,
  ModuleVisibilityContext,
} from '@dao-dao/types'
import { RETROACTIVE_COMPENSATION_ENABLED } from '@dao-dao/utils'

import { Renderer } from './Renderer'

export const RetroactiveCompensationModule: Module = {
  id: ModuleId.RetroactiveCompensation,
  title: 'Retroactive Compensation',
  description:
    "Reward contributors for work they've already done. Vote on how to distribute payments in regular cycles.",
  Icon: HistoryOutlined,
  IconFilled: HistoryRounded,
  location: ModuleDisplayLocation.Tab,
  visibilityContext: ModuleVisibilityContext.Always,
  supportsDaoCreation: true,
  // Hidden (not offered on creation and no tab) when the retroactive
  // compensation service is not configured on this deployment.
  isChainSupported: () => RETROACTIVE_COMPENSATION_ENABLED,
  Renderer,
}

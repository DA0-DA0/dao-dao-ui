import { ComponentMeta, ComponentStory } from '@storybook/react'

import { PageHeaderContent } from '@dao-dao/stateful'

import { ChainNotSupported } from './ChainNotSupported'

export default {
  title:
    'DAO DAO / packages / stateless / components / not_found / ChainNotSupported',
  component: ChainNotSupported,
} as ComponentMeta<typeof ChainNotSupported>

const Template: ComponentStory<typeof ChainNotSupported> = (args) => (
  <ChainNotSupported {...args} />
)

export const Default = Template.bind({})
Default.args = {
  PageHeaderContent,
  chainId: 'osmosis-1',
  fallbackPath: '/dao/osmo1dao',
}

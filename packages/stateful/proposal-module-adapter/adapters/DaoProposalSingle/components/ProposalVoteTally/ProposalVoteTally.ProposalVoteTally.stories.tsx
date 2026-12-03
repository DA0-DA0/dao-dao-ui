import { ComponentMeta, ComponentStory } from '@storybook/react'

import { ProcessedTQType } from '@dao-dao/types'

import { ProposalVoteTally } from './ProposalVoteTally'

export default {
  title:
    'DAO DAO / packages / stateful / proposal-module-adapter / adapters / DaoProposalSingle / components / ProposalVoteTally',
  component: ProposalVoteTally,
} as ComponentMeta<typeof ProposalVoteTally>

const Template: ComponentStory<typeof ProposalVoteTally> = (args) => (
  <div className="max-w-xl">
    <ProposalVoteTally {...args} />
  </div>
)

export const Default = Template.bind({})
Default.args = {
  votesInfo: {
    threshold: {
      type: ProcessedTQType.Majority,
      display: 'Majority',
    },
    quorum: {
      type: ProcessedTQType.Percent,
      value: 34,
      display: '34%',
    },
    yesVotes: 873,
    noVotes: 54,
    abstainVotes: 73,
    totalVotingPower: 3703,
    turnoutTotal: 1000,
    turnoutPercent: (1000 / 3703) * 100,
    turnoutYesPercent: 87.3,
    turnoutNoPercent: 5.4,
    turnoutAbstainPercent: 7.3,
    totalYesPercent: (873 / 3703) * 100,
    totalNoPercent: (54 / 3703) * 100,
    totalAbstainPercent: (73 / 3703) * 100,
    thresholdReached: false,
    quorumReached: false,
  },
  open: true,
  earlyPassWindow: {
    canPassEarly: true,
  },
  individualVotes: {
    yes: 873,
    no: 54,
    abstain: 73,
  },
  isPreProposeApproverProposal: false,
}
Default.parameters = {
  design: {
    type: 'figma',
    url: 'https://www.figma.com/file/ZnQ4SMv8UUgKDZsR5YjVGH/Dao-2.0?node-id=983%3A90273',
  },
}

export const NoQuorum = Template.bind({})
NoQuorum.args = {
  ...Default.args,
  votesInfo: {
    ...Default.args!.votesInfo!,
    quorum: undefined,
  },
}
NoQuorum.parameters = Default.parameters

// An 80% absolute threshold with no quorum, where 60 of 100 voted yes and 30
// abstained. The contract excludes abstain from the threshold, so yes needs
// 80% of 70 = 56, and the 60% yes segment clears the caret at 56%.
export const NoQuorumAbstainExcluded = Template.bind({})
NoQuorumAbstainExcluded.args = {
  ...Default.args,
  votesInfo: {
    threshold: {
      type: ProcessedTQType.Percent,
      value: 80,
      display: '80%',
    },
    quorum: undefined,
    yesVotes: 60,
    noVotes: 0,
    abstainVotes: 30,
    totalVotingPower: 100,
    turnoutTotal: 90,
    turnoutPercent: 90,
    turnoutYesPercent: (60 / 90) * 100,
    turnoutNoPercent: 0,
    turnoutAbstainPercent: (30 / 90) * 100,
    totalYesPercent: 60,
    totalNoPercent: 0,
    totalAbstainPercent: 30,
    thresholdReached: true,
    quorumReached: false,
  },
  individualVotes: {
    yes: 60,
    no: 0,
    abstain: 30,
  },
  open: false,
}
NoQuorumAbstainExcluded.parameters = Default.parameters

// Before the minimum voting period ends, the contract cannot pass a proposal
// early, so the hint says when it can.
export const MinVotingPeriod = Template.bind({})
MinVotingPeriod.args = {
  ...Default.args,
  earlyPassWindow: {
    canPassEarly: true,
    after: {
      date: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
}
MinVotingPeriod.parameters = Default.parameters

// A delegate voted yes with 300 voting power for delegators who have not voted.
// The contract only counts that once voting ends, so the hint shows the
// individual votes it counts before then.
export const DelegatedVotes = Template.bind({})
DelegatedVotes.args = {
  ...Default.args,
  individualVotes: {
    yes: 573,
    no: 54,
    abstain: 73,
  },
}
DelegatedVotes.parameters = Default.parameters

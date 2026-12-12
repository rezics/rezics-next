import type { Meta, StoryObj } from '@storybook/react-vite';
import { EntityAnalysisView } from '../../../entity-analysis/view';
import {
  postReactionObservation,
  realmMemberObservation,
  type AnalysisSection,
} from '../../../entity-analysis/observations';

const meta = {
  title: 'Content/Analysis/Entity Analysis',
  id: 'patterns-entity-analysis',
  component: EntityAnalysisView,
  parameters: { layout: 'fullscreen' },
  args: {
    locale: 'en',
    messages: {
      empty: 'No analysis to show.',
      unavailable: 'Unavailable',
      preparing: 'Preparing',
      observed: (value) => value + ' observed',
      lowerBound: (value) => 'At least ' + value,
      estimate: (value) => 'About ' + value,
    },
  },
} satisfies Meta<typeof EntityAnalysisView>;
export default meta;
type Story = StoryObj<typeof meta>;

const realm: AnalysisSection = {
  id: 'realm',
  source: 'Worldbuilding Realm',
  cohort: 'Members · latest available snapshot',
  metrics: [
    {
      id: 'members',
      label: 'Members',
      observation: realmMemberObservation({ state: 'current', version: 'sample', count: 136 }),
    },
  ],
};

export const Zone: Story = {
  args: {
    title: 'Worldbuilding Zone analysis (fixture)',
    sections: [
      {
        id: 'catalogue',
        source: 'Zone catalogue',
        cohort: 'Unique matching catalogue records',
        metrics: [
          { id: 'works', label: 'Works', observation: { kind: 'exact', value: 84, version: 'sample' } },
          { id: 'changes', label: 'Recent changes', observation: { kind: 'unavailable' } },
        ],
      },
      realm,
    ],
  },
};

export const Realm: Story = { args: { title: 'Realm analysis (fixture)', sections: [realm] } };

export const Post: Story = {
  args: {
    title: 'Post analysis (fixture)',
    sections: [
      {
        id: 'post-reactions',
        source: 'Selected post',
        cohort: 'Projected reactions · not reach or unique readers',
        metrics: [
          { id: 'like', label: 'Likes', observation: postReactionObservation({ like: 4 }, 'like') },
          { id: 'love', label: 'Love', observation: postReactionObservation({}, 'love') },
        ],
      },
    ],
  },
};

export const Creator: Story = {
  args: {
    title: 'Creator analysis (fixture)',
    sections: [
      {
        id: 'publishing',
        source: 'Creator portfolio',
        cohort: 'Authorized publications only',
        metrics: [{ id: 'works', label: 'Published works', observation: { kind: 'preparing' } }],
      },
    ],
  },
};

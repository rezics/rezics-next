import { PatternStory } from '../../page';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { MineFollowingPageView } from '../../../library/mine-following-page';

const meta = {
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path="/library/following">
        <Story />
      </PatternStory>
    ),
  ],
  title: 'Library/Following/Following Kind Navigation',
  id: 'pages-library-following-kind-navigation',
  component: MineFollowingPageView,
  parameters: { layout: 'fullscreen' },
  args: { page: { signedIn: true, follows: [], next: null, kindUnavailable: true }, kind: 'realm' },
} satisfies Meta<typeof MineFollowingPageView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const EmptyRealm: Story = {
  args: { page: { signedIn: true, follows: [], next: null }, kind: 'realm' },
};

export const Unavailable: Story = {};

export const PreviousAvailable: Story = {
  args: {
    page: { signedIn: true, follows: [], next: 'opaque/next+' },
    cursor: 'opaque/current+',
    kind: 'subject',
    navigation: {
      previous: { cursor: null, kind: 'subject' },
      busy: false,
      unsettledRemoval: false,
      move: () => true,
      removalChanged: () => {},
    },
  },
};

export const SparseZoneContinuation: Story = {
  args: {
    page: { signedIn: true, follows: [], next: 'opaque/zone-next+' },
    cursor: 'opaque/zone-current+',
    kind: 'zone',
    navigation: {
      previous: { cursor: null, kind: 'zone' },
      busy: false,
      unsettledRemoval: false,
      move: () => true,
      removalChanged: () => {},
    },
  },
};

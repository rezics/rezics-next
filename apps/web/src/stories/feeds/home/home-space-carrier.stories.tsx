import type { Meta, StoryObj } from '@storybook/react-vite';
import { HomeFeed } from '../../../features/pages/home-feed';
import type { FeedItem, FeedPage } from '../../../features/pages/home-feed-read';
import { getLocale } from '../../../paraglide/runtime.js';

const realm = (id: string, title: string, address: string | null, summary?: string): FeedItem => ({
  id: `discovery:community:${id}`,
  source: 'discovery',
  occurredAt: null,
  key: { owner: 'community', kind: 'realm', route: 0, id },
  summary: { id, title, address, ...(summary ? { summary } : {}) },
  destination: { kind: 'realm', id, title, address },
});

const page: FeedPage = {
  feedItems: [
    realm(
      '00000000-0000-7000-8000-000000000011',
      'Atlas readers',
      'atlas-reading-room',
      'Compare maps and translations of The Atlas of Borrowed Days.',
    ),
    realm('00000000-0000-7000-8000-000000000012', 'Evening readers', null),
  ],
  next: null,
  asOf: '2026-11-04T00:00:00Z',
  sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
};

function RealmDiscoveryReading() {
  return (
    <div className="p-4">
      <HomeFeed result={{ state: 'ready', page }} locale={getLocale()} />
    </div>
  );
}

const meta = {
  title: 'Feeds/Home/Realm Discovery',
  id: 'pages-discovery-home-space-carrier-reading',
  component: RealmDiscoveryReading,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta<typeof RealmDiscoveryReading>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NamedAndUnnamedRealms: Story = {};

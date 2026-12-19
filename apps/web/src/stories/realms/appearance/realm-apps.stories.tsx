import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { RealmApps, type RealmAppLookup } from '../../../community/realm-apps';
import { PatternStory } from '../../page';

const first = '973cac10-9260-4095-ae53-4237c3b92fad';
const second = '04b21a28-5031-4520-8e45-4b9cfbd8fb6b';
const issuer = 'https://auth.example.test';
const available: RealmAppLookup = async () => ({
  issuer,
  next: null,
  apps: [
    {
      app_id: first,
      name: 'The book club reader',
      organization: { organization_id: '70002ac4-a28d-7791-821a-40cd6ffc143d', handle: 'reading-room' },
      platform: 'web',
      homepage: 'https://club.example.test/',
      privacy: 'https://club.example.test/privacy',
      support: 'https://club.example.test/help',
    },
    {
      app_id: second,
      name: 'One chapter at a time',
      organization: null,
      platform: 'mobile',
      homepage: 'https://chapter.example.test/',
      privacy: 'https://chapter.example.test/privacy',
      support: 'https://chapter.example.test/help',
    },
  ],
});

const meta = {
  title: 'Realms/Appearance/Selected apps',
  render: ({ load }) => (
    <PatternStory path="/realms">
      <div className="max-w-xs">
        <RealmApps appIds={[first, second]} load={load} />
      </div>
    </PatternStory>
  ),
} satisfies Meta<{ load: RealmAppLookup }>;
export default meta;
type Story = StoryObj<typeof meta>;
export const PublicApps: Story = {
  args: { load: available },
  async play({ canvasElement }) {
    const reader = await within(canvasElement).findByRole('link', { name: /The book club reader/ });
    await expect(reader).toHaveAttribute('href', issuer + '/apps?app_id=' + first);
    await expect(reader).toHaveAttribute('referrerpolicy', 'no-referrer');
  },
};
export const DirectoryUnavailable: Story = {
  args: {
    load: async () => {
      throw new Error('Unavailable');
    },
  },
};

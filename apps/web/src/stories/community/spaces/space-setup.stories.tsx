import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Community/Realms/Realm Setup Page',
  id: 'pages-community-space-setup',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const NewCommunity: Story = {
  render: () => <PageStory visitor="Signed In" path="/realms/new" />,
  play: async (context) => {
    await pageReady(context);
    await within(context.canvasElement).findByRole('heading', { level: 1, name: m.realm_setup_heading() });
    await expect(
      await within(context.canvasElement).findByRole('button', { name: m.realm_setup_create_realm() }),
    ).toBeVisible();
  },
};

export const NewCommunityRtl: Story = {
  render: () => (
    <div dir="rtl">
      <PageStory visitor="Signed In" path="/realms/new" />
    </div>
  ),
  play: NewCommunity.play!,
};

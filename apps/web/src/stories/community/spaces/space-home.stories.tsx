import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { PageStory, pageReady } from '../../page';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  interfaceRealmTitle,
} from '../../../kernel/fake/realm-home-interface';

const meta = {
  title: 'Community/Realms/Realm Home',
  id: 'pages-community-space',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ByAddress: Story = {
  render: () => <PageStory visitor="Signed Out" path={`/realms/by-address/${interfaceRealmAddress}`} />,
  play: async (context) => {
    await pageReady(context);
    await expect(
      await within(context.canvasElement).findByRole('heading', { level: 1, name: interfaceRealmTitle }),
    ).toBeVisible();
  },
};

export const ByIdentity: Story = {
  render: () => <PageStory visitor="Signed Out" path={`/realms/${interfaceRealmId}`} />,
  play: ByAddress.play!,
};

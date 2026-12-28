import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareWalletInference } from '../../../kernel/fake/economy-wallet';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Commerce/Economy/Wallet AI Usage',
  id: 'pages-economy-wallet-inference',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Synthetic requests, token counts and test credits. No model or payment provider runs.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Usage: Story = {
  render: () => <PageStory visitor="Signed In" path="/economy/wallet" prepareFixture={prepareWalletInference} />,
  play: async ({ canvasElement }) => {
    const usage = await within(canvasElement).findByRole('region', { name: m.economy_inference_history() });
    await expect(within(usage).getByText(m.economy_inference_released())).toBeVisible();
  },
};

export const FindHeldRequest: Story = {
  tags: ['!dev'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/economy/wallet?asset=TEST-CREDIT&before=5"
      prepareFixture={prepareWalletInference}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = m.economy_inference_history();
    const nav = await canvas.findByRole('navigation', { name });
    const next = within(nav).getByRole('link', { name: m.economy_next_page() });
    await expect(next.getAttribute('href')).toContain('before=5');
    await userEvent.click(next);
    await expect(await canvas.findByText(m.economy_inference_review())).toBeVisible();
    await expect(canvas.getByRole('heading', { name })).toHaveFocus();
    await userEvent.click(
      within(canvas.getByRole('navigation', { name })).getByRole('link', { name: m.economy_first_page() }),
    );
    await expect(await canvas.findByText(m.economy_inference_released())).toBeVisible();
    await expect(canvas.getByRole('heading', { name })).toHaveFocus();
  },
};

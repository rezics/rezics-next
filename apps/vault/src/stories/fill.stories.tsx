import { expect, waitFor, within } from 'storybook/test';
import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';

export default {
  title: 'Items/Fill on a website',
  component: VaultPreview,
  args: { scenario: 'similar', page: 'logins' },
} satisfies Meta<typeof VaultPreview>;

const open: NonNullable<Story['play']> = async ({ canvas, canvasElement, userEvent, args }) => {
  await userEvent.click(await canvas.findByRole('button', { name: 'How to fill' }));
  const help = within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Fill a website login' }),
  );
  await waitFor(() =>
    expect(help.getByText(args.fillPlatform === 'android' ? 'Extensions' : 'Alt+Shift+V')).toBeVisible(),
  );
};
export const Android: Story = { args: { fillPlatform: 'android' }, play: open };
export const Desktop: Story = { args: { fillPlatform: 'desktop' }, play: open };

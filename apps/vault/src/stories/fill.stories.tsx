import { expect, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Session } from '../session';
import { ClientContext } from '../ui';
import { previewClient } from './fixture';

function Manager({ platform }: { platform: 'android' | 'desktop' }) {
  const [client] = useState(() => previewClient('similar'));
  return (
    <ClientContext value={client}>
      <Session initialPage="logins" fillPlatform={platform} />
    </ClientContext>
  );
}

const meta = {
  title: 'Items/Fill on a website',
  component: Manager,
  tags: ['api-owner'],
} satisfies Meta<typeof Manager>;
export default meta;
type Story = StoryObj<typeof meta>;
const open: NonNullable<Story['play']> = async ({ canvas, canvasElement, userEvent, args }) => {
  await userEvent.click(await canvas.findByRole('button', { name: 'How to fill' }));
  const help = within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Fill a website login' }),
  );
  await waitFor(() => expect(help.getByText(args.platform === 'android' ? 'Extensions' : 'Alt+Shift+V')).toBeVisible());
};
export const Android: Story = { args: { platform: 'android' }, play: open };
export const Desktop: Story = { args: { platform: 'desktop' }, play: open };

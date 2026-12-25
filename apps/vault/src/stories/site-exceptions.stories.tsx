import { useState, useSyncExternalStore } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { SiteExceptions } from '../site-exceptions';
import { ClientContext } from '../ui';
import { previewClient } from './fixture';

function BlockedSites() {
  const [client] = useState(() => {
    const client = previewClient('localProfile');
    for (const host of ['docs', 'office', 'archive', 'mail', 'account', 'team', 'work', 'portal']) {
      void client.setSiteException('https://' + host + '.example.invalid', true);
    }
    void client.setSiteException('https://work.example.invalid:8443', true);
    return client;
  });
  const state = useSyncExternalStore(client.subscribe, client.snapshot);
  return (
    <ClientContext value={client}>
      <article className="mx-auto grid max-w-2xl gap-8 px-5 py-6 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <SiteExceptions state={state} />
      </article>
    </ClientContext>
  );
}

const meta = { title: 'Settings/Blocked sites', component: BlockedSites } satisfies Meta<typeof BlockedSites>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReviewPort: Story = {
  name: 'Block a separate port',
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByText('Blocked sites (9)'));
    await userEvent.type(await canvas.findByLabelText('Site to block'), 'https://mail.example.invalid:8443/inbox');
    await userEvent.click(canvas.getByRole('button', { name: 'Review site' }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await waitFor(() => expect(dialog.getByText('https://mail.example.invalid:8443')).toBeVisible());
  },
};

export const AllowOneSite: Story = {
  name: 'Find a blocked site',
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByText('Blocked sites (9)'));
    const search = await canvas.findByRole('searchbox', { name: 'Search blocked sites' });
    await userEvent.type(search, 'work');
    await expect(canvas.getAllByRole('button', { name: /Allow logins for https:\/\/work/ })).toHaveLength(2);
    await userEvent.clear(search);
    await userEvent.type(search, 'https://work.example.invalid/inbox');
    await expect(canvas.getByRole('button', { name: 'Allow logins for https://work.example.invalid' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /8443/ })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Allow logins for https://work.example.invalid' }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await waitFor(() => expect(dialog.getByText('https://work.example.invalid')).toBeVisible());
  },
};

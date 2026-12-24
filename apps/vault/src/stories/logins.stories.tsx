import { expect, within } from 'storybook/test';
import { useState, useSyncExternalStore } from 'react';
import { SiteLogins as Panel } from '../autofill';
import { SiteExceptions } from '../site-exceptions';
import { VaultSession } from '../session';
import { ClientContext } from '../ui';
import { previewClient } from './fixture';
import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Items/Logins', id: 'everyday', component: VaultPreview, tags: ['api-owner'] } satisfies Meta<
  typeof VaultPreview
>;

export const StudioAccounts: Story = { name: 'Studio mail login', play: openItem(/^Studio mail\b/) };
export const EditLogin: Story = {
  name: 'Edit Studio mail',
  play: async (context) => {
    await openItem(/^Studio mail\b/)(context);
    await context.userEvent.click(await context.canvas.findByRole('button', { name: 'Edit' }));
  },
};

export const SimilarLogins: Story = {
  name: 'Same name, different accounts',
  args: { scenario: 'similar' },
};

function Website({ damaged = false, many = false }: { damaged?: boolean; many?: boolean }) {
  const [client] = useState(() => previewClient(many ? 'siteAccounts' : damaged ? 'damagedSites' : 'similar'));
  const state = useSyncExternalStore(client.subscribe, client.snapshot);
  const [result, finish] = useState('');
  return (
    <ClientContext value={client}>
      {result ? (
        <p role="status">{result}</p>
      ) : (
        <Panel
          state={state}
          view={state.vaults[0]}
          site="https://mail.example.invalid"
          active={() => true}
          dismiss={() => finish('Dismissed')}
          confirm={async () => finish('Simulated fill. No website received a login.')}
        />
      )}
      <div className="mx-auto mt-6 max-w-2xl px-4">
        <SiteExceptions state={state} />
      </div>
    </ClientContext>
  );
}

export const SiteLogins: Story = { name: 'Website logins', render: () => <Website /> };

export const UnreadableSites: Story = { name: 'Unavailable site exceptions', render: () => <Website damaged /> };

export const BusySite: Story = { name: 'Multiple vaults on one site', render: () => <Website many /> };

export const SameSiteUsername: Story = {
  name: 'Adding a username already saved in several vaults',
  render: () => <Website many />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Add login for this site' }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.type(await dialog.findByLabelText('Username or email'), 'mina@example.invalid');
    await expect(dialog.getByText('4 saved logins use this username on this site.')).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: 'Save as a separate login' })).not.toBeChecked();
    await expect(dialog.queryByRole('button', { name: 'Save' })).toBeNull();
  },
};

export const SharedSiteLogin: Story = {
  name: 'Same account in a read-only vault',
  render: () => <Website many />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Choose a login/ }));
    const panel = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.type(await panel.findByRole('searchbox'), 'north quay');
    await userEvent.click(await panel.findByRole('button', { name: /mina@example\.invalid.*Read-only/ }));
    await expect(await panel.findByRole('button', { name: 'Fill login' })).toBeEnabled();
    await expect(panel.queryByRole('button', { name: 'Edit login' })).toBeNull();
    await expect(panel.getByText(/Read-only · You can fill/)).toBeVisible();
  },
};

function LoginDestinations() {
  const [client] = useState(() => previewClient('loginDestinations'));
  const [site, setSite] = useState<string | undefined>('https://mail.example.invalid:8443');
  return (
    <ClientContext value={client}>
      <VaultSession
        initialPage="totp"
        login={{
          site,
          active: () => !!site,
          dismiss: () => setSite(undefined),
          confirm: async () => setSite(undefined),
        }}
      />
    </ClientContext>
  );
}

export const SaveFromAuthenticator: Story = {
  name: 'Save from a read-only vault',
  render: () => <LoginDestinations />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Add login for this site' }));
    const chooser = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(chooser.getByText('https://mail.example.invalid:8443')).toBeVisible();
    await expect(chooser.queryByRole('button', { name: /Book club/ })).toBeNull();
    await expect(chooser.getByRole('button', { name: /North Quay.*Only this profile/ })).toBeEnabled();
    await expect(chooser.getByRole('button', { name: /North Quay.*Shared with 1/ })).toBeEnabled();
    await expect(chooser.queryByLabelText('Secret')).toBeNull();
  },
};

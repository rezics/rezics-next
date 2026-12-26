import { useEffect, useState } from 'react';
import { VaultSession } from '../session';
import { ClientContext } from '../ui';
import { expiredSiteRequest } from '../autofill';
import { previewClient } from './fixture';

import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';

export default { title: 'Access/Profile setup', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const Welcome: Story = { name: 'Open account vaults', args: { scenario: 'welcome' } };
export const CreateLocalProfile: Story = { name: 'Create a local profile', args: { scenario: 'new' } };
export const FirstVault: Story = { name: 'First vault', args: { scenario: 'empty' } };
export const LockedDevice: Story = { name: 'Unlock a device', args: { scenario: 'locked' } };

function WebsiteSetup({ expired = false }: { expired?: boolean }) {
  const [client] = useState(() => previewClient(expired ? 'empty' : 'new'));
  const [message, setMessage] = useState<string | undefined>(expired ? expiredSiteRequest : undefined);
  const [pending, setPending] = useState(!expired);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      setPending(false);
      setMessage(expiredSiteRequest);
    }, 120_000);
    return () => clearTimeout(timer);
  }, [pending]);
  return (
    <ClientContext value={client}>
      <VaultSession
        login={{
          site: pending ? 'https://mail.example.invalid' : undefined,
          message,
          ...(message === expiredSiteRequest && {
            back: {
              origin: 'https://mail.example.invalid',
              open: () => setMessage('Original tab selected. No login was sent.'),
            },
          }),
          active: () => pending,
          dismiss: () => {
            setPending(false);
            setMessage(undefined);
          },
          confirm: async () => {
            setPending(false);
            setMessage('Simulated fill. No website received a login.');
          },
        }}
      />
    </ClientContext>
  );
}

export const FirstWebsiteLogin: Story = { name: 'From a website to your first login', render: () => <WebsiteSetup /> };
export const ExpiredWebsiteLogin: Story = {
  name: 'Expired website request after setup',
  render: () => <WebsiteSetup expired />,
};

export const ManagedVault: Story = { name: 'Account recovery', args: { scenario: 'managed', page: 'settings' } };
export const SignedInDevice: Story = {
  name: 'Account on a phone',
  args: { scenario: 'managedDevice', page: 'settings' },
};
export const IndependentVault: Story = { name: 'Set up independent vaults', args: { scenario: 'staged' } };

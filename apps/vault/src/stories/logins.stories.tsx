import { useState, useSyncExternalStore } from 'react';
import { SiteLogins as Panel } from '../autofill';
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

function Website() {
  const [client] = useState(() => previewClient('similar'));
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
    </ClientContext>
  );
}

export const SiteLogins: Story = { name: 'Website logins', render: () => <Website /> };

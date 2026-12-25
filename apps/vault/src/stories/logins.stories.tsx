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

export const LocalProfile: Story = {
  name: 'Offline profile identity',
  args: { page: 'logins', scenario: 'localProfile' },
};
export const PausedProfile: Story = {
  name: 'Another account signed in',
  args: { page: 'logins', scenario: 'pausedProfile' },
};

export const PausedSave: Story = {
  name: 'Review the original account before saving',
  args: PausedProfile.args,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'New item' }));
    const editor = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(editor.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.click(
      editor.getByRole('checkbox', { name: /Save to Vault profile Personal paired with sample-personal/ }),
    );
    await expect(editor.getByRole('button', { name: 'Save' })).toBeEnabled();
  },
};

export const AllLogins: Story = {
  name: 'Logins across vaults',
  args: { scenario: 'loginLibrary', page: 'logins' },
};

export const FindAccount: Story = {
  name: 'Same service in three vaults',
  args: AllLogins.args,
  play: async ({ canvas, userEvent }) => {
    const search = await canvas.findByRole('searchbox', { name: 'Search logins' });
    await userEvent.type(search, 'not-indexed');
    await expect(canvas.getByText('No matching logins')).toBeVisible();
    await userEvent.clear(search);
    await userEvent.type(search, 'GitHub');
    await expect(canvas.getAllByRole('button', { name: /^GitHub/ })).toHaveLength(3);
    const reader = canvas.getByRole('button', { name: /book-club.*Read-only/ });
    await userEvent.click(reader);
    await expect(await canvas.findByRole('heading', { name: 'GitHub' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Edit' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Back to logins' }));
    await expect(search).toHaveValue('GitHub');
    await expect(reader).toHaveFocus();
  },
};

export const LoginConflict: Story = {
  name: 'Two versions in the login library',
  args: { page: 'logins', scenario: 'conflict' },
};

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

function Website({
  damaged = false,
  many = false,
  trash = false,
}: {
  damaged?: boolean;
  many?: boolean;
  trash?: boolean;
}) {
  const [client] = useState(() =>
    previewClient(trash ? 'siteTrash' : many ? 'siteAccounts' : damaged ? 'damagedSites' : 'similar'),
  );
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
          confirm={async (_, purpose) =>
            finish(
              purpose === 'signup'
                ? 'Simulated sign-up. No website received a login.'
                : 'Simulated fill. No website received a login.',
            )
          }
        />
      )}
      <div className="mx-auto mt-6 max-w-2xl px-4">
        <SiteExceptions state={state} />
      </div>
    </ClientContext>
  );
}

export const SiteLogins: Story = { name: 'Website logins', render: () => <Website /> };

export const SignUp: Story = {
  name: 'Generate and review a new sign-up',
  render: () => <Website />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Add login for this site' }));
    const editor = within(await body.findByRole('dialog'));
    await userEvent.type(editor.getByLabelText('Username or email'), 'reader@example.invalid');
    await userEvent.click(editor.getByRole('button', { name: 'Generate password' }));
    await userEvent.click(editor.getByRole('button', { name: 'Save' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Review sign-up' }));
    const review = within(await body.findByRole('dialog', { name: 'Review sign-up' }));
    await expect(review.getByText('reader@example.invalid')).toBeVisible();
    await expect(review.getByRole('button', { name: 'Fill sign-up form' })).toBeEnabled();
    await expect(review.queryByRole('button', { name: 'Fill login' })).toBeNull();
  },
};

export const RejectedPassword: Story = {
  name: 'Retry sign-up with the site’s password rules',
  render: () => <Website many />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: /Choose a login/ }));
    const picker = within(await body.findByRole('dialog'));
    await userEvent.click(
      await picker.findByRole('button', { name: /mina@example.invalid.*North Quay.*Only this profile/ }),
    );
    await userEvent.click(await picker.findByRole('button', { name: 'Update password' }));
    const editor = within(await body.findByRole('dialog', { name: 'Update password' }));
    await userEvent.click(editor.getByText(/Generator options/));
    await userEvent.selectOptions(editor.getByRole('combobox', { name: 'Length' }), '16');
    const symbols = editor.getByLabelText('Allowed symbols');
    await userEvent.clear(symbols);
    await userEvent.type(symbols, '!@');
    await userEvent.click(editor.getByRole('button', { name: 'Generate password' }));
    await userEvent.click(editor.getByRole('button', { name: 'Save password' }));
    await userEvent.click(await body.findByRole('button', { name: 'Review sign-up' }));
    const review = within(await body.findByRole('dialog', { name: 'Review sign-up' }));
    await expect(review.getByText('mina@example.invalid')).toBeVisible();
    await expect(review.getByRole('button', { name: 'Fill sign-up form' })).toBeEnabled();
  },
};

export const UnreadableSites: Story = { name: 'Unavailable site exceptions', render: () => <Website damaged /> };

export const BusySite: Story = { name: 'Multiple vaults on one site', render: () => <Website many /> };

export const DeletedLogins: Story = { name: 'Deleted accounts on this website', render: () => <Website trash /> };

export const RecoverLogin: Story = {
  name: 'Restore a duplicate and review before filling',
  render: () => <Website trash />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Review trash (26)' }));
    const picker = within(await body.findByRole('dialog'));
    const deleted = await picker.findAllByRole('button', { name: /mina@example.invalid.*Archive.*Item ID/ });
    await userEvent.click(deleted[1]!);
    await expect(picker.getByText(/Existing logins will be kept/)).toBeVisible();
    await userEvent.click(picker.getByRole('button', { name: 'Restore login' }));
    await expect(await body.findByRole('button', { name: 'Review restored login' })).toBeEnabled();
    await expect(body.queryByRole('button', { name: 'Fill login' })).toBeNull();
  },
};

export const PreviousPassword: Story = {
  name: 'Undo a password update for one account',
  render: () => <Website many />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    async function openPassword() {
      await userEvent.click(await canvas.findByRole('button', { name: /Choose a login/ }));
      const picker = within(await body.findByRole('dialog'));
      await userEvent.click(
        await picker.findByRole('button', { name: /mina@example.invalid.*North Quay.*Only this profile/ }),
      );
      await userEvent.click(await picker.findByRole('button', { name: 'Update password' }));
      return within(await body.findByRole('dialog', { name: 'Update password' }));
    }
    const update = await openPassword();
    const field = update.getByLabelText('New password');
    await expect(field).toHaveValue('');
    await expect(update.getByRole('button', { name: 'Save password' })).toBeDisabled();
    await userEvent.type(field, 'fictional-sample');
    await userEvent.click(update.getByRole('button', { name: 'Save password' }));
    await userEvent.click(await body.findByRole('button', { name: 'Review undo' }));
    const review = within(await body.findByRole('dialog', { name: 'Restore saved password' }));
    await expect(review.getByRole('button', { name: 'Restore password' })).toBeEnabled();
  },
};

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
    await expect(panel.queryByRole('button', { name: 'Update password' })).toBeNull();
    await expect(panel.getByText(/Read-only · You can fill/)).toBeVisible();
  },
};

function LoginDestinations({ library = false }: { library?: boolean }) {
  const [client] = useState(() => previewClient(library ? 'loginLibrary' : 'loginDestinations'));
  const [site, setSite] = useState<string | undefined>('https://mail.example.invalid:8443');
  return (
    <ClientContext value={client}>
      <VaultSession
        initialPage={library ? 'logins' : 'totp'}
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

export const SaveFromLogins: Story = {
  name: 'Site request above the login library',
  render: () => <LoginDestinations library />,
};

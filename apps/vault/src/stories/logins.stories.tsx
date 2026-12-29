import { expect, waitFor, within } from 'storybook/test';
import { useState, useSyncExternalStore } from 'react';
import { expiredSiteRequest, SiteLogins as Panel } from '../autofill';
import { SiteExceptions } from '../site-exceptions';
import { VaultSession } from '../session';
import { ClientContext } from '../ui';
import { previewClient, type Scenario } from './fixture';
import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Items/Logins', id: 'everyday', component: VaultPreview, tags: ['api-owner'] } satisfies Meta<
  typeof VaultPreview
>;

export const LocalProfile: Story = {
  name: 'Offline profile identity',
  args: { page: 'logins', scenario: 'localProfile' },
};
export const LockProfile: Story = {
  name: 'Lock all Vault tabs',
  args: LocalProfile.args,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Vault profile/ }));
    const profile = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(profile.getByText(/clears unsaved edits in all Vault tabs/)).toBeVisible();
    await userEvent.click(profile.getByRole('button', { name: 'Lock Vault' }));
    await expect(await canvas.findByLabelText('Master password')).toBeVisible();
  },
};
export const PausedProfile: Story = {
  name: 'Check the paired account while sync is paused',
  args: { page: 'logins', scenario: 'pausedProfile' },
};

export const PausedProfileSettings: Story = {
  name: 'Find sync settings without locking Vault',
  args: PausedProfile.args,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Vault profile · Personal' }));
    const sheet = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    const profile = within(sheet);
    const settings = profile.getByRole('button', { name: 'Open sync settings' });
    await expect(profile.getByText('Paired account').parentElement).toHaveTextContent(
      'sample-personal@example.invalid',
    );
    await expect(profile.getByText(/clears unsaved edits in all Vault tabs/)).toBeInTheDocument();
    settings.focus();
    await userEvent.keyboard('{Enter}');
    const sync = await canvas.findByRole('region', { name: 'Sync and devices' });
    await expect(sync).toHaveTextContent('sample-personal@example.invalid');
    await expect(sync).toHaveTextContent('Account changed · sync paused');
    await expect(canvas.getByRole('button', { name: 'Vault profile · Personal' })).toBeVisible();
  },
};

export const MissingPairing: Story = {
  name: 'Sync paused without a paired account identifier',
  args: { page: 'logins', scenario: 'missingPairing' },
};

export const OfflineProfile: Story = {
  name: 'Paired profile while offline',
  args: { page: 'logins', scenario: 'offlineProfile' },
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

export const IncompleteLogins: Story = {
  name: 'Check missing website login details',
  args: { page: 'logins', scenario: 'similar', fillPlatform: 'desktop' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Incomplete logins (2)' }));
    await expect(canvas.getByRole('button', { name: /Needs a username and a password/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Needs a password/ })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /client-deliveries/ })).toBeNull();
  },
};

export const RepairAddress: Story = {
  name: 'Add an HTTPS address and return to the remaining logins',
  args: { ...AllLogins.args, fillPlatform: 'desktop' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Incomplete logins (3)' }));
    await expect(canvas.queryByRole('button', { name: /Meeting room|Reading list|book-club/ })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: /Studio printer.*Needs an HTTPS address/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Edit' }));
    const editor = within(await body.findByRole('dialog'));
    const address = editor.getByLabelText('Website or host');
    await userEvent.type(address, 'print.example.invalid');
    await expect(editor.getByText(/Needs an HTTPS address for website filling/)).toBeInTheDocument();
    await userEvent.clear(address);
    await userEvent.type(address, 'https://print.example.invalid:8443/login');
    await expect(editor.getByText('https://print.example.invalid:8443')).toBeInTheDocument();
    await userEvent.click(editor.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(canvas.getByText('Website logins allowed')).toBeVisible());
    await userEvent.click(canvas.getByRole('button', { name: 'Back to logins' }));
    await expect(canvas.getByRole('button', { name: 'Incomplete logins (2)' })).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.queryByRole('button', { name: /Studio printer/ })).toBeNull();
    await expect(canvas.getAllByRole('button', { name: /GitHub/ })).toHaveLength(2);
  },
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

function Website({ scenario = 'similar', replaceOnSave = false }: { scenario?: Scenario; replaceOnSave?: boolean }) {
  const [client] = useState(() => previewClient(scenario));
  const state = useSyncExternalStore(client.subscribe, client.snapshot);
  const [result, finish] = useState('');
  const [ended, end] = useState(false);
  // The save publishes a new snapshot before its promise settles. Simulate a second
  // same-origin page taking over the request at that exact point.
  const [original] = useState(state);
  return (
    <ClientContext value={client}>
      {result ? (
        <p role="status">{result}</p>
      ) : (
        <Panel
          state={state}
          view={state.vaults[0]}
          site={ended ? undefined : 'https://mail.example.invalid'}
          message={ended ? expiredSiteRequest : undefined}
          requestKey={replaceOnSave && original !== state ? 'second' : 'first'}
          active={() => !ended && (!replaceOnSave || client.snapshot() === state)}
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
      <div
        className="mx-auto mt-6 max-w-2xl px-4"
        data-site-fixture
        ref={(node) => {
          if (!node) return;
          const expire = () => end(true);
          node.addEventListener('expire', expire);
          // Another manager can commit both changes while this one is suspended.
          const interrupt = () => {
            void client.setSiteException('https://mail.example.invalid', true);
            void client.setSiteException('https://mail.example.invalid', false);
          };
          node.addEventListener('block-allow', interrupt);
          return () => {
            node.removeEventListener('expire', expire);
            node.removeEventListener('block-allow', interrupt);
          };
        }}
      >
        <SiteExceptions state={state} />
      </div>
    </ClientContext>
  );
}

export const SiteLogins: Story = { name: 'Website logins', render: () => <Website /> };

async function generate({ canvas, canvasElement, userEvent }: Parameters<NonNullable<Story['play']>>[0]) {
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(await canvas.findByRole('button', { name: 'Add login for this site' }));
  const editor = within(await body.findByRole('dialog'));
  await userEvent.type(editor.getByLabelText('Username or email'), 'reader@example.invalid');
  await userEvent.click(editor.getByRole('button', { name: 'Generate password' }));
  return { body, editor };
}

export const SignUp: Story = {
  name: 'Generate and review a new sign-up',
  render: () => <Website />,
  play: async (context) => {
    const { canvas, userEvent } = context;
    const { body, editor } = await generate(context);
    await userEvent.click(editor.getByRole('button', { name: 'Save' }));
    const signup = await canvas.findByRole('button', { name: 'Review sign-up' });
    await expect(signup).toHaveAccessibleDescription(
      /https:\/\/mail\.example\.invalid.*saved locally.*reader@example\.invalid.*submit.*yourself/i,
    );
    await expect(canvas.getByRole('button', { name: 'Choose a login (3)' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Add another login' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Fill sign-up form' })).toBeNull();
    await userEvent.click(signup);
    const review = within(await body.findByRole('dialog', { name: 'Review sign-up' }));
    await expect(review.getByText('reader@example.invalid')).toBeVisible();
    await expect(review.getByRole('button', { name: 'Fill sign-up form' })).toBeEnabled();
    await expect(review.queryByRole('button', { name: 'Fill login' })).toBeNull();
  },
};

export const ReallowSite: Story = {
  name: 'Allow ordinary login review after blocking a sign-up',
  render: () => <Website />,
  play: async (context) => {
    const { canvas, userEvent } = context;
    const { body, editor } = await generate(context);
    await userEvent.click(editor.getByRole('button', { name: 'Save' }));
    await expect(await canvas.findByRole('button', { name: 'Review sign-up' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Block site' }));
    await userEvent.click(await body.findByRole('button', { name: 'Block logins' }));
    const allow = await canvas.findByRole('button', { name: 'Allow logins' });
    await userEvent.click(allow);
    const confirm = within(await body.findByRole('dialog', { name: 'Allow logins for this site?' }));
    await waitFor(() => expect(confirm.getByText('https://mail.example.invalid')).toBeVisible());
    await expect(canvas.queryByRole('button', { name: /Choose a login/ })).toBeNull();
    await userEvent.click(confirm.getByRole('button', { name: 'Allow logins' }));
    await expect(await canvas.findByRole('button', { name: 'Choose a login (3)' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Review sign-up' })).toBeNull();
  },
};

export const BlockFromLibrary: Story = {
  name: 'One blocked site across accounts and vaults',
  args: { page: 'logins', scenario: 'siteAccounts', fillPlatform: 'desktop' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const search = await canvas.findByRole('searchbox', { name: 'Search logins' });
    await userEvent.type(search, 'mina');
    await userEvent.click(
      await canvas.findByRole('button', { name: /Studio mail.*mina@example.invalid.*North Quay.*Only this profile/ }),
    );
    await userEvent.click(await canvas.findByRole('button', { name: 'Block site' }));
    const dialog = within(await body.findByRole('dialog', { name: 'Block logins for this site?' }));
    await waitFor(() => expect(dialog.getByText('https://mail.example.invalid')).toBeVisible());
    await userEvent.click(dialog.getByRole('button', { name: 'Block logins' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to logins' }));
    await expect(canvas.getAllByRole('button', { name: /Studio mail.*Site blocked/ })).toHaveLength(4);
    await expect(canvas.getByRole('button', { name: /Separate origin/ })).not.toHaveTextContent('Site blocked');
    await userEvent.click(canvas.getByRole('button', { name: /Studio mail.*Site blocked.*Read-only/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Allow logins' }));
    const allow = within(await body.findByRole('dialog', { name: 'Allow logins for this site?' }));
    await waitFor(() => expect(allow.getByText('https://mail.example.invalid')).toBeVisible());
  },
};

export const ExpiredDraft: Story = {
  name: 'Finish a draft after the page request ends',
  render: () => <Website />,
  play: async (context) => {
    const { canvasElement, userEvent } = context;
    const { body, editor } = await generate(context);
    canvasElement.querySelector('[data-site-fixture]')!.dispatchEvent(new Event('expire'));
    await expect(await editor.findByText(/The page request ended/)).toBeVisible();
    await expect(editor.queryByText(/Review sign-up/)).toBeNull();
    await expect(editor.getByLabelText('Username or email')).toHaveValue('reader@example.invalid');
    await userEvent.click(editor.getByRole('button', { name: 'Save' }));
    const receipt = within(await body.findByRole('dialog', { name: 'Login saved in Vault' }));
    await expect(receipt.getByText('https://mail.example.invalid')).toBeVisible();
    await expect(receipt.queryByRole('button', { name: /Fill|Review sign-up/ })).toBeNull();
  },
};

export const ReplacedOnSave: Story = {
  name: 'Another request for the same site while saving',
  render: () => <Website replaceOnSave />,
  play: async (context) => {
    const { body, editor } = await generate(context);
    await context.userEvent.click(editor.getByRole('button', { name: 'Save' }));
    const receipt = within(await body.findByRole('dialog', { name: 'Login saved in Vault' }));
    await context.userEvent.click(receipt.getByRole('button', { name: 'Done' }));
    await expect(await context.canvas.findByRole('button', { name: /Choose a login/ })).toBeVisible();
    await expect(body.queryByRole('button', { name: 'Review sign-up' })).toBeNull();
  },
};

export const RejectedPassword: Story = {
  name: 'Retry sign-up with the site’s password rules',
  render: () => <Website scenario="siteAccounts" />,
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
    await userEvent.click(editor.getByRole('combobox', { name: 'Length' }));
    await userEvent.click(await body.findByRole('option', { name: '16' }));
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

export const UnreadableSites: Story = {
  name: 'Unavailable site exceptions',
  render: () => <Website scenario="damagedSites" />,
};

export const BusySite: Story = {
  name: 'Multiple vaults on one site',
  render: () => <Website scenario="siteAccounts" />,
};

export const DeletedLogins: Story = {
  name: 'Deleted accounts on this website',
  render: () => <Website scenario="siteTrash" />,
};

export const RecoverLogin: Story = {
  name: 'Restore a duplicate and review before filling',
  render: () => <Website scenario="siteTrash" />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Review trash (26)' }));
    const picker = within(await body.findByRole('dialog'));
    const deleted = await picker.findAllByRole('button', { name: /mina@example.invalid.*Archive/ });
    await userEvent.click(deleted[1]!);
    await expect(picker.getByText(/Existing logins will be kept/)).toBeVisible();
    await userEvent.click(picker.getByRole('button', { name: 'Restore login' }));
    await expect(await body.findByRole('button', { name: 'Review restored login' })).toBeEnabled();
    await expect(body.queryByRole('button', { name: 'Fill login' })).toBeNull();
  },
};

export const ManualReplacement: Story = {
  name: 'Review undo after updating in Logins',
  args: { scenario: 'similar', page: 'logins' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: /Studio mail.*mina@example.invalid.*North Quay/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Update password' }));
    await userEvent.click(await body.findByRole('button', { name: 'Generate password' }));
    await userEvent.click(body.getByRole('button', { name: 'Save password' }));
    const confirmation = within(await body.findByRole('dialog', { name: 'Password saved in Vault' }));
    await expect(confirmation.getByText('mina@example.invalid')).toBeVisible();
    await expect(confirmation.getByRole('button', { name: 'Review undo' })).toBeVisible();
  },
};

export const RecoverPassword: Story = {
  name: 'Recover a password after a later edit',
  args: { scenario: 'rejectedLogin', page: 'logins' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: /Studio mail.*mina@example.invalid/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Recover password' }));
    const history = within(await body.findByRole('dialog', { name: 'Recover password' }));
    const older = await history.findByRole('button', { name: /Previous password/ });
    await expect(history.getAllByRole('listitem')).toHaveLength(1);
    await expect(history.queryByRole('button', { name: 'Restore password' })).toBeNull();
    await userEvent.click(older);
    const confirmation = within(await body.findByRole('dialog', { name: 'Restore saved password' }));
    await expect(confirmation.getByText('mina@example.invalid')).toBeVisible();
    await expect(confirmation.getByRole('button', { name: 'Restore password' })).toBeEnabled();
  },
};

export const SiteRecovery: Story = {
  name: 'Recover the selected account after a later edit',
  render: () => <Website scenario="rejectedLogin" />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: /Choose a login/ }));
    const picker = within(await body.findByRole('dialog'));
    await userEvent.click(await picker.findByRole('button', { name: /mina@example.invalid/ }));
    await userEvent.click(await picker.findByRole('button', { name: 'Update password' }));
    await userEvent.click(await body.findByRole('button', { name: 'Recover password' }));
    const list = within(await body.findByRole('dialog', { name: 'Recover password' }));
    const previous = await list.findByRole('button', { name: /Previous password/ });
    await expect(list.getAllByRole('listitem')).toHaveLength(1);
    await userEvent.click(previous);
    canvasElement.querySelector('[data-site-fixture]')!.dispatchEvent(new Event('expire'));
    const review = within(await body.findByRole('dialog', { name: 'Restore saved password' }));
    await expect(await review.findByText(/The page request ended/)).toBeVisible();
    await expect(review.getByText('mina@example.invalid')).toBeVisible();
    await expect(review.getByRole('button', { name: 'Restore password' })).toBeEnabled();
    await expect(review.queryByRole('button', { name: /Fill/ })).toBeNull();
  },
};

export const SameNameVaults: Story = {
  name: 'Choose between identical accounts in same-name vaults',
  render: () => <Website scenario="identicalAccounts" />,
};

export const IdenticalLogins: Story = {
  name: 'Open identical logins in same-name vaults',
  args: { page: 'logins', scenario: 'identicalAccounts' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const search = await canvas.findByRole('searchbox', { name: 'Search logins' });
    await userEvent.type(search, 'mina 000001f6');
    const choice = await canvas.findByRole('button', { name: /Studio mail.*00000262.*000001f6/ });
    await userEvent.click(choice);
    const detail = await canvas.findByRole('article');
    await userEvent.click(await within(detail).findByRole('button', { name: 'Edit' }));
    const editor = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await expect(editor).toHaveTextContent('00000262');
    await expect(editor).toHaveTextContent('000001f6');
    await userEvent.keyboard('{Escape}');
    await expect(detail).toHaveTextContent('00000262');
    await expect(detail).toHaveTextContent('000001f6');
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to logins' }));
    await expect(search).toHaveValue('mina 000001f6');
    await expect(choice).toHaveFocus();
  },
};

export const UpdatedLogin: Story = {
  name: 'Return to the updated login in two identically named vaults',
  render: SameNameVaults.render!,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: /Choose a login/ }));
    const picker = within(await body.findByRole('dialog'));
    await userEvent.type(await picker.findByRole('searchbox', { name: 'Search logins' }), 'mina 000001f6');
    await expect(picker.getAllByRole('button', { name: /mina@example.invalid/ })).toHaveLength(1);
    await userEvent.click(picker.getByRole('button', { name: /mina@example.invalid.*000001f6/ }));
    await userEvent.click(await picker.findByRole('button', { name: 'Update password' }));
    const update = within(await body.findByRole('dialog', { name: 'Update password' }));
    await userEvent.type(update.getByLabelText('New password'), 'fictional-sample');
    await userEvent.click(update.getByRole('button', { name: 'Save password' }));
    await userEvent.click(await body.findByRole('button', { name: 'Review updated login' }));
    const review = within(await body.findByRole('dialog', { name: 'Review login' }));
    await waitFor(() =>
      expect(review.getByRole('button', { name: /Copy reference .*Vault .*000001f6/ })).toBeVisible(),
    );
    await expect(review.getByRole('button', { name: /Copy reference .*Item ID .*00000262/ })).toBeVisible();
    await expect(review.getByRole('button', { name: 'Fill login' })).toBeEnabled();
  },
};

export const InterruptedUpdate: Story = {
  name: 'Another window blocked and allowed the site during a password update',
  render: () => <Website scenario="identicalAccounts" />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: /Choose a login/ }));
    const picker = within(await body.findByRole('dialog'));
    await userEvent.click((await picker.findAllByRole('button', { name: /Only this profile/ }))[0]!);
    await userEvent.click(await picker.findByRole('button', { name: 'Update password' }));
    const editor = within(await body.findByRole('dialog', { name: 'Update password' }));
    await userEvent.type(editor.getByLabelText('New password'), 'fictional-sample');
    canvasElement.querySelector('[data-site-fixture]')!.dispatchEvent(new Event('block-allow'));
    const notice = await body.findByRole('dialog', { name: 'Site access changed' });
    await waitFor(() => expect(notice).toBeVisible());
    await expect(body.queryByLabelText('New password')).toBeNull();
    await expect(body.queryByRole('button', { name: 'Fill login' })).toBeNull();
  },
};

export const PreviousPassword: Story = {
  name: 'Undo a password update for one account',
  render: () => <Website scenario="siteAccounts" />,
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
  render: () => <Website scenario="siteAccounts" />,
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
  render: () => <Website scenario="siteAccounts" />,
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

function LoginDestinations({ library = false, conflict = false }: { library?: boolean; conflict?: boolean }) {
  const [client] = useState(() =>
    previewClient(conflict ? 'siteConflict' : library ? 'loginLibrary' : 'loginDestinations'),
  );
  const [site, setSite] = useState<string | undefined>(
    conflict ? 'https://mail.example.invalid' : 'https://mail.example.invalid:8443',
  );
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

export const ConflictDuplicate: Story = {
  name: 'Same username in an unresolved login',
  render: () => <Website scenario="conflict" />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Add login for this site' }));
    const draft = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.type(draft.getByLabelText('Username or email'), 'mina@example.invalid');
    await expect(draft.getByText(/This username has conflicting versions/)).toBeVisible();
    const choice = draft.getByRole('checkbox', { name: 'Save as a separate login' });
    await expect(choice).not.toBeChecked();
    await expect(draft.queryByRole('button', { name: 'Save' })).toBeNull();
    await userEvent.click(choice);
    await expect(draft.getByRole('button', { name: 'Save' })).toBeVisible();
    await userEvent.click(choice);
  },
};

export const ConflictReturn: Story = {
  name: 'Resolve a login saved on two different ports',
  render: () => <LoginDestinations conflict />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Review conflicts (1)' }));
    const conflicts = within(await body.findByRole('dialog', { name: 'Review conflicts' }));
    await expect(conflicts.queryByText(/port-member/)).toBeNull();
    await userEvent.click(conflicts.getByRole('button', { name: /mina@example.invalid.*Studio/ }));
    const versions = await canvas.findAllByRole('button', { name: 'Review and merge' });
    await userEvent.click(versions[1]!);
    const editor = within(await body.findByRole('dialog', { name: 'Review and merge' }));
    await expect(editor.getByLabelText('Website or host')).toHaveValue('https://mail.example.invalid:8443');
    await userEvent.click(editor.getByRole('button', { name: 'Save merged version' }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: /Review conflicts/ })).toBeNull());
    await userEvent.click(await canvas.findByRole('button', { name: 'Review login' }));
    const review = within(await body.findByRole('dialog', { name: 'Review login' }));
    await waitFor(() => expect(review.getByText(/Personal mail/)).toBeVisible());
    await expect(review.queryByText(/port-member/)).toBeNull();
    await expect(review.getByRole('button', { name: 'Fill login' })).toBeEnabled();
  },
};

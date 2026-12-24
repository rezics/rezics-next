import { useMemo } from 'react';
import { AuthShell } from '../../../frame';
import type { SharingGrant, SharingTransport } from '../../../sharing-request';
import { Sharing } from '../../../sharing-view';
import { SecurityPage } from '../../../routes/security';
import type { InventorySource } from '../../../security-inventory-view';
import type { InventoryPage } from '../../../security-inventory';
import { initial } from '../security/fixtures';
import { AuthStory, storyAccount } from '../../support/auth-story';

type Scenario = 'grants' | 'empty' | 'stale' | 'sameName' | 'connected';

const bookClubs = ['app-322d80a7-e56a-4090-a028-f9376eb1983f', 'app-b927cca5-d169-4d8d-b421-e797e6d44c1c'] as const;

function exampleTransport(scenario: Scenario): SharingTransport {
  const expires_at = new Date(Date.now() + 300_000).toISOString();
  const account_id = storyAccount;
  let grants: SharingGrant[] =
    scenario === 'empty'
      ? []
      : [
          {
            name: 'Book club',
            client_id: bookClubs[0],
            claims: ['profile', 'email', 'reading_status'],
            expires_at,
            revision: '9834ba3f-e652-49af-9c52-34f7b3d61f21',
          },
          {
            name: 'The independent bookshop and library map',
            client_id: bookClubs[1],
            claims: ['reading_status'],
            expires_at,
            revision: '77f07e02-9b7c-4795-9014-7ad39559de94',
          },
        ];
  if (scenario === 'connected') {
    grants[0]!.claims = ['email'];
    grants[1]!.name = grants[0]!.name;
    grants[1]!.claims = ['profile', 'reading_status'];
  }
  if (scenario === 'sameName') {
    grants = grants.map((grant) => ({
      ...grant,
      name: 'IndependentBookshopAndLibraryMapForTheInternationalAssociationOfBookCollectors',
    }));
  }
  return async (request) => {
    if (request.action === 'list') return { ok: true, body: { account_id, grants, next: null } };
    const { client_id } = request;
    const grant = grants.find((row) => row.client_id === client_id);
    if (request.account_id !== account_id) return { ok: false, status: 409, body: null, retryAfter: null };
    if (request.action === 'check') return { ok: true, body: { account_id, client_id, grant: grant ?? null } };
    const { revision, retain } = request;
    if (grant?.revision !== revision) return { ok: false, status: 409, body: null, retryAfter: null };
    if (scenario === 'stale') {
      grants = [];
      return { ok: false, status: 409, body: null, retryAfter: null };
    }
    grants = grants.flatMap((grant) => {
      if (grant.client_id !== client_id) return [grant];
      return retain.length ? [{ ...grant, claims: retain, revision: 'e11e8935-f40e-4057-846d-923b7dc7832f' }] : [];
    });
    return { ok: true, body: { account_id, client_id, revision, claims: retain } };
  };
}

function ConnectedExample({ sharing }: { sharing: SharingTransport }) {
  const preview = useMemo(() => {
    const rows = bookClubs.map((client_id) => ({
      client_id,
      display_name: 'Book club',
      granted: ['openid'],
      status: 'current',
      reducible: true,
      pending_reduction: false,
    }));
    const source: InventorySource = async (view) =>
      ({
        kind: 'ready',
        next: null,
        rows: view === 'clients' ? [] : rows,
      }) as InventoryPage<typeof view>;
    return {
      source,
      rows,
      update(client: string, retained: string[]) {
        const row = rows.find((item) => item.client_id === client);
        if (row && !retained.length) {
          row.status = 'inactive';
          row.granted = [];
          row.reducible = false;
        }
      },
    };
  }, []);
  return (
    <AuthStory grants={preview.rows} onConsent={preview.update} sharing={sharing}>
      <SecurityPage
        initial={initial}
        inventorySource={preview.source}
        identitySource={async () => ({ kind: 'ready', accountId: storyAccount, email: 'reader@example.test' })}
      />
    </AuthStory>
  );
}

function Example({ scenario }: { scenario: Scenario }) {
  const transport = useMemo(() => exampleTransport(scenario), [scenario]);
  if (scenario === 'connected') return <ConnectedExample sharing={transport} />;
  return (
    <AuthShell>
      <Sharing transport={transport} />
    </AuthShell>
  );
}

export default {
  title: 'Account/Connected Applications/Optional Data Sharing',
  id: 'pages-account-sharing',
  component: Example,
  parameters: { docs: { story: { inline: false } } },
};

export const ManageSharing = { args: { scenario: 'grants' } };
export const ExpiredAtConfirmation = { args: { scenario: 'stale' } };
export const NoApprovals = { args: { scenario: 'empty' } };
export const ConnectedApp = {
  name: 'Check sharing for one of two Book clubs',
  args: { scenario: 'connected' },
  beforeEach() {
    const previous = window.location.href;
    window.history.replaceState(window.history.state, '', '#connections');
    return () => window.history.replaceState(window.history.state, '', previous);
  },
};
export const SameName = { args: { scenario: 'sameName' } };

import type { SharingGrant, SharingTransport } from '../../../sharing-request';
import { SecurityPage } from '../../../routes/security';
import type { InventorySource } from '../../../security-inventory-view';
import type { InventoryPage, GrantedConsent } from '../../../security-inventory';
import { initial } from '../security/fixtures';
import { AuthStory, storyAccount } from '../../support/auth-story';

export type SharingScenario = 'lostReply' | 'readback' | 'grants' | 'empty' | 'stale' | 'sameName' | 'connected';

const bookClubs = ['app-322d80a7-e56a-4090-a028-f9376eb1983f', 'app-b927cca5-d169-4d8d-b421-e797e6d44c1c'] as const;

export function sharingFixture(scenario: SharingScenario) {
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
  let failRead = false;
  const transport: SharingTransport = async (request) => {
    grants = grants.filter((grant) => Date.parse(grant.expires_at) > Date.now());
    if (failRead && request.action !== 'revoke') {
      failRead = false;
      return { ok: false, status: 503, body: null, retryAfter: null };
    }
    if (request.action === 'list')
      return { ok: true, body: { viewer: 's'.repeat(43), account_id, grants, next: null } };
    const { client_id } = request;
    const grant = grants.find((row) => row.client_id === client_id);
    if (request.account_id !== account_id) return { ok: false, status: 409, body: null, retryAfter: null };
    if (request.action === 'check')
      return { ok: true, body: { viewer: 's'.repeat(43), account_id, client_id, grant: grant ?? null } };
    const { revision, retain } = request;
    if (grant?.revision !== revision) return { ok: false, status: 409, body: null, retryAfter: null };
    if (scenario === 'stale') {
      grants = [];
      return { ok: false, status: 409, body: null, retryAfter: null };
    }
    failRead = scenario === 'readback';
    grants = grants.flatMap((grant) => {
      if (grant.client_id !== client_id) return [grant];
      return retain.length ? [{ ...grant, claims: retain, revision: crypto.randomUUID() }] : [];
    });
    if (scenario === 'lostReply') return { ok: false, status: 503, body: null, retryAfter: null };
    return { ok: true, body: { account_id, client_id, revision, claims: retain } };
  };
  const rows: GrantedConsent[] = bookClubs.map((client_id) => ({
    client_id,
    display_name: grants.find((grant) => grant.client_id === client_id)?.name ?? 'Book club',
    granted: ['openid'],
    status: 'current',
    reducible: true,
    pending_reduction: false,
  }));
  const source: InventorySource = async (view) =>
    ({
      kind: 'ready',
      next: null,
      rows: view === 'clients' ? [] : structuredClone(rows),
    }) as InventoryPage<typeof view>;
  return {
    transport,
    source,
    rows,
    update(client: string, retained: string[]) {
      const row = rows.find((item) => item.client_id === client);
      if (row && !retained.length) {
        grants = grants.filter((grant) => grant.client_id !== client);
        row.status = 'inactive';
        row.granted = [];
        row.reducible = false;
      }
    },
  };
}
export type SharingFixture = ReturnType<typeof sharingFixture>;
export function ConnectedExample({ sharing: preview }: { sharing: SharingFixture }) {
  return (
    <AuthStory grants={preview.rows} onConsent={preview.update} sharing={preview.transport}>
      <SecurityPage
        initial={initial}
        inventorySource={preview.source}
        identitySource={async () => ({ kind: 'ready', accountId: storyAccount, email: 'reader@example.test' })}
      />
    </AuthStory>
  );
}

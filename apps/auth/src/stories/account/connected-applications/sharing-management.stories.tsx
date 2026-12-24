import { useMemo } from 'react';
import { AuthShell } from '../../../frame';
import type { SharingGrant, SharingTransport } from '../../../sharing-request';
import { Sharing } from '../../../sharing-view';
import { storyAccount } from '../../support/auth-story';

type Scenario = 'grants' | 'empty' | 'stale' | 'sameName';

function exampleTransport(scenario: Scenario): SharingTransport {
  const expires_at = new Date(Date.now() + 300_000).toISOString();
  const account_id = storyAccount;
  let grants: SharingGrant[] =
    scenario === 'empty'
      ? []
      : [
          {
            name: 'Book club',
            client_id: 'app-322d80a7-e56a-4090-a028-f9376eb1983f',
            claims: ['profile', 'email', 'reading_status'],
            expires_at,
            revision: '9834ba3f-e652-49af-9c52-34f7b3d61f21',
          },
          {
            name: 'The independent bookshop and library map',
            client_id: 'app-b927cca5-d169-4d8d-b421-e797e6d44c1c',
            claims: ['reading_status'],
            expires_at,
            revision: '77f07e02-9b7c-4795-9014-7ad39559de94',
          },
        ];
  if (scenario === 'sameName') {
    grants = grants.map((grant) => ({
      ...grant,
      name: 'IndependentBookshopAndLibraryMapForTheInternationalAssociationOfBookCollectors',
    }));
  }
  return async (request) => {
    if (request.action === 'list') return { ok: true, body: { account_id, grants, next: null } };
    const { client_id, revision, retain } = request;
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

function Example({ scenario }: { scenario: Scenario }) {
  const transport = useMemo(() => exampleTransport(scenario), [scenario]);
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
export const SameName = { args: { scenario: 'sameName' } };

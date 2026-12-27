import { AuthPage, AuthShell } from '../../../frame';
import { OperatedIdentity, OpeningIdentities } from '../../../operated-identity';
import { OperatorName } from '../../../operator-choice';
import { OrganizationIdentity } from '../../../organization-identity';
import { m } from '../../../paraglide/messages.js';

export default {
  title: 'Account/Managed Accounts/Identity Labels',
  id: 'pages-account-identity-labels',
  parameters: {
    docs: {
      description: {
        component:
          'Read-only excerpts with synthetic accounts. Compare the operator and software account in each pair.',
      },
    },
  },
};

const human = '01a1a000-0000-7000-8000-000000000101';
const archive = {
  id: '01a1a000-0000-7000-8000-000000000102',
  kind: 'organization' as const,
  displayName: 'North Atlantic Community Archive and Open Collections Working Group',
  handle: 'north-atlantic-community-archive-and-open-collections-east',
};
const indexer = '01a1a000-0000-7000-8000-000000000103';

function Pair({ operator, subject, handle }: { operator: typeof archive; subject: string; handle: string }) {
  const peers = [subject, operator.id];
  return (
    <dl className="divide-y">
      <OperatedIdentity role="subject" label={m.auth_automated_created()} id={subject} peers={peers}>
        <strong>@{handle}</strong>
      </OperatedIdentity>
      <OperatedIdentity role="operator" label={m.auth_automated_operator()} id={operator.id} peers={peers}>
        <OperatorName operator={operator} personal={false} />
      </OperatedIdentity>
    </dl>
  );
}

export const NamedOperator = {
  render: () => (
    <AuthShell>
      <AuthPage heading={m.auth_home_accounts_group()}>
        <Pair
          operator={{ ...archive, displayName: 'Atlas Editors', handle: 'atlas-editors' }}
          subject={indexer}
          handle="atlas-indexer"
        />
      </AuthPage>
    </AuthShell>
  ),
};

export const SimilarOperators = {
  render: () => (
    <AuthShell>
      <AuthPage heading={m.auth_home_accounts_group()}>
        <div className="space-y-6">
          <Pair operator={archive} subject={indexer} handle="archive-indexer-east" />
          <Pair
            operator={{
              ...archive,
              id: '01a1a000-0000-7000-8000-000000000104',
              handle: 'north-atlantic-community-archive-and-open-collections-west',
            }}
            subject="01a1a000-0000-7000-8000-000000000105"
            handle="archive-indexer-west"
          />
        </div>
      </AuthPage>
    </AuthShell>
  ),
};

export const Organization = {
  render: () => (
    <AuthShell>
      <AuthPage heading={m.auth_members_heading()}>
        <OrganizationIdentity
          organization={archive}
          organizationId={archive.id}
          accountId={human}
          handle="avery"
          label={m.auth_members_your_role() + ' · ' + m.auth_members_member()}
        />
      </AuthPage>
    </AuthShell>
  ),
};

export const NoPublicNames = {
  render: () => (
    <AuthShell>
      <AuthPage heading={m.auth_home_accounts_group()}>
        <OpeningIdentities human={human} operator={archive.id} subject={indexer} kind="organization" />
      </AuthPage>
    </AuthShell>
  ),
};

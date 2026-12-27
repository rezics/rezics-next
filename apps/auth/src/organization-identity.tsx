import { AuthIdentifier } from './auth-identifier';
import { PrivateAccount } from './private-account';
import { m } from './paraglide/messages.js';
import type { MembershipIdentity } from './organization-membership';

export function OrganizationIdentity({
  accountId,
  organizationId,
  organization,
  label,
  handle,
  compareInSecurity = false,
}: {
  accountId: string;
  organizationId?: string | undefined;
  organization?: Pick<MembershipIdentity, 'handle' | 'displayName'> | undefined;
  label: string;
  handle?: string | null | undefined;
  compareInSecurity?: boolean;
}) {
  const peers = organizationId ? [organizationId, accountId] : [accountId];
  const name = organization?.displayName?.trim();
  const address = organization?.handle?.trim();
  return (
    <div className="grid min-w-0 gap-3">
      {organizationId && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 wrap-anywhere">
          <bdi className="font-semibold">
            {name || (address ? '@' + address : m.auth_opening_operator_organization())}
          </bdi>
          {name && address && <bdi className="text-sm text-muted-foreground">@{address}</bdi>}
          {!address && <AuthIdentifier value={organizationId} label={m.auth_members_organization_id()} peers={peers} />}
        </div>
      )}
      <PrivateAccount
        accountId={accountId}
        email={null}
        handle={handle}
        label={label}
        fallback={<AuthIdentifier full={compareInSecurity} value={accountId} label={label} peers={peers} />}
      />
      {compareInSecurity && (
        <a
          className="inline-flex min-h-11 w-fit items-center text-sm text-balance underline underline-offset-4"
          href="/security"
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.auth_organization_compare_account()}
        </a>
      )}
    </div>
  );
}

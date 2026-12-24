import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { PrivateAccount } from './private-account';
import { m } from './paraglide/messages.js';

export function OrganizationIdentity({
  accountId,
  organizationId,
  label,
  handle,
}: {
  accountId: string;
  organizationId?: string | undefined;
  label: string;
  handle?: string | null | undefined;
}) {
  const peers = organizationId ? [organizationId, accountId] : [accountId];
  const identifier = (value: string) => (
    <ShortIdentifier
      value={value}
      peers={peers}
      labels={{
        copy: m.auth_owned_copy(),
        copied: m.auth_owned_copied(),
        failed: m.auth_owned_copy_failed(),
        inspect: m.auth_connected_inspect_id(),
        collapse: m.auth_connected_hide_id(),
      }}
    />
  );
  return (
    <div className="grid min-w-0 gap-2">
      {organizationId && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          {m.auth_members_organization_id()}
          {identifier(organizationId)}
        </div>
      )}
      <PrivateAccount
        accountId={accountId}
        email={null}
        label={label}
        fallback={
          <>
            {handle && <bdi className="font-medium">@{handle}</bdi>}
            {identifier(accountId)}
          </>
        }
      />
    </div>
  );
}

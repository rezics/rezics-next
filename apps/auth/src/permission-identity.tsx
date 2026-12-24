import { AccountIdentifier, PrivateAccount } from './private-account';
import { m } from './paraglide/messages.js';

export function ClientIdentifier({ id }: { id: string }) {
  return (
    <>
      <span className="me-1 text-sm font-normal text-muted-foreground">{m.auth_owned_identifier()}</span>{' '}
      <bdi dir="ltr" className="select-text font-mono">
        {id}
      </bdi>
    </>
  );
}

export type PermissionActor = { email: string | null; accountId: string };

export function PermissionAccount({ account }: { account: PermissionActor }) {
  return (
    <PrivateAccount
      accountId={account.accountId}
      email={account.email}
      label={m.auth_account_identity_heading()}
      fallback={<AccountIdentifier accountId={account.accountId} />}
    />
  );
}

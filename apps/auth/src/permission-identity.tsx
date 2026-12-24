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
  if (!account.email)
    return (
      <p className="wrap-anywhere">
        {m.auth_account_identity_account_id({ accountId: '\u2066' + account.accountId + '\u2069' })}
      </p>
    );
  return (
    <p className="wrap-anywhere">{m.auth_login_current_account({ account: '\u2068' + account.email + '\u2069' })}</p>
  );
}

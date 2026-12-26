import { AuthIdentifier } from './auth-identifier';
import { AccountIdentifier, PrivateAccount } from './private-account';
import { m } from './paraglide/messages.js';

export function ClientIdentifier({
  id,
  peers,
  full,
}: {
  id: string;
  peers?: readonly string[] | undefined;
  full?: boolean;
}) {
  return <AuthIdentifier value={id} label={m.auth_owned_identifier()} peers={peers} full={full} />;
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

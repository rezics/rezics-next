import type { ConnectProfile } from '@rezics/auth-contract';
import { m } from './paraglide/messages.js';
import { AccountIdentifier, PrivateAccount, privateAccountLines } from './private-account';

type Identity = { email: string | null; account_id: string; profile?: ConnectProfile | undefined };

export function signInLabel(account: Identity) {
  const { primary, secondary } = privateAccountLines(
    account.email,
    account.profile?.name,
    account.profile?.preferred_username,
  );
  const identifier = secondary || account.account_id;
  return primary && primary !== identifier ? primary + ' ' + identifier : identifier;
}

export function SignInIdentity({
  account,
  current = false,
  peers,
}: {
  account: Identity;
  current?: boolean;
  peers?: readonly string[];
}) {
  return (
    <PrivateAccount
      accountId={account.account_id}
      email={account.email}
      name={account.profile?.name}
      handle={account.profile?.preferred_username}
      label={current && m.auth_account_identity_heading()}
      fallback={
        <>
          <AccountIdentifier peers={peers} accountId={account.account_id} />
          {!account.profile?.name && <span className="text-sm text-muted-foreground">{m.auth_login_no_email()}</span>}
        </>
      }
    />
  );
}

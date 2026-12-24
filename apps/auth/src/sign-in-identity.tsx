import { m } from './paraglide/messages.js';
import { AccountIdentifier, PrivateAccount } from './private-account';

type Identity = { email: string | null; account_id: string };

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
      separateDomain={!current}
      label={current && m.auth_account_identity_heading()}
      fallback={
        <>
          <span className="text-base font-medium">{m.auth_login_no_email()}</span>
          <AccountIdentifier accountId={account.account_id} peers={peers} />
        </>
      }
    />
  );
}

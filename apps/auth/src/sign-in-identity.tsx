import { m } from './paraglide/messages.js';

export function AccountLabel({ account }: { account: string }) {
  const at = account.lastIndexOf('@');
  return (
    <bdi>
      {at < 1 ? (
        account
      ) : (
        <>
          {account.slice(0, at)}
          <wbr />
          {account.slice(at)}
        </>
      )}
    </bdi>
  );
}

export function SignInIdentity({ account }: { account: string }) {
  return (
    <p className="grid min-w-0 gap-1 wrap-anywhere">
      <span className="text-sm text-muted-foreground">{m.auth_account_identity_heading()}</span>
      <span className="text-base font-medium">
        <AccountLabel account={account} />
      </span>
    </p>
  );
}

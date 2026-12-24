import { UserRound } from 'lucide-react';
import { m } from './paraglide/messages.js';

type Identity = { email: string | null; account_id: string };

export function SignInIdentity({ account, current = false }: { account: Identity; current?: boolean }) {
  const { email, account_id } = account;
  const at = email?.lastIndexOf('@') ?? -1;
  const initials = email && at > 0 ? Array.from(email).at(0)! + (Array.from(email.slice(at + 1)).at(0) ?? '') : '';
  return (
    <span className="flex min-w-0 items-center gap-3 text-start wrap-anywhere">
      <span
        aria-hidden="true"
        data-initials={initials}
        data-current={current}
        className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold uppercase data-[current=true]:bg-primary data-[current=true]:text-primary-foreground empty:before:content-[attr(data-initials)]"
      >
        {!initials && <UserRound />}
      </span>
      <span className="grid min-w-0 gap-0.5">
        {current && (
          <span className="text-sm font-normal text-muted-foreground">{m.auth_account_identity_heading()}</span>
        )}
        {email && at > 0 ? (
          <bdi dir="ltr" className={current ? 'text-lg font-semibold' : 'text-base font-medium'}>
            {email.slice(0, at)}
            <span className="block text-sm font-semibold text-muted-foreground">{email.slice(at)}</span>
          </bdi>
        ) : (
          <>
            <span className="font-medium">{m.auth_login_no_email()}</span>
            <bdi className="text-sm font-normal text-muted-foreground">
              {m.auth_account_identity_account_id({ accountId: account_id })}
            </bdi>
          </>
        )}
      </span>
    </span>
  );
}

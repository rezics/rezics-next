import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from './paraglide/messages.js';

export function privateAccountLines(email: string | null, name?: string | null, handle?: string | null) {
  const username = handle ? '@' + handle : null;
  const primary = name?.trim() || username || email;
  const secondary = email || username;
  return { primary, secondary, username };
}

/** Only use the identity disclosed by the current Auth read. Never resolve a public profile here. */
export function PrivateAccount({
  accountId,
  email,
  label,
  name,
  handle,
  fallback,
}: {
  accountId: string;
  email: string | null;
  label?: ReactNode;
  name?: string | null | undefined;
  handle?: string | null | undefined;
  fallback: ReactNode;
}) {
  const { primary, secondary, username } = privateAccountLines(email, name, handle);
  const at = email?.lastIndexOf('@') ?? -1;
  const address =
    email && at > 0 ? (
      <>
        {email.slice(0, at)}
        <wbr />
        <span className="inline-block max-w-full">{email.slice(at)}</span>
      </>
    ) : (
      email
    );

  return (
    <span className="flex min-w-0 items-center gap-3 text-start wrap-anywhere">
      <AccountAvatar accountId={accountId}>
        {primary ? initials(primary === email ? primary.replace('@', ' ') : primary) : <UserRound className="size-5" />}
      </AccountAvatar>
      <span className="grid min-w-0 gap-0.5">
        {label && <span className="text-sm font-normal text-muted-foreground">{label}</span>}
        {primary && (
          <bdi
            dir={primary === email || primary === username ? 'ltr' : 'auto'}
            className="text-base leading-snug font-semibold text-foreground"
          >
            {primary === email ? (
              address
            ) : primary === username ? (
              primary
            ) : (
              <span className="line-clamp-2">{primary}</span>
            )}
          </bdi>
        )}
        {secondary && secondary !== primary && (
          <bdi dir="ltr" className="text-sm leading-snug font-normal text-muted-foreground">
            {secondary === email ? address : secondary}
          </bdi>
        )}
        {!secondary && fallback}
      </span>
    </span>
  );
}

export function AccountIdentifier({ accountId, peers }: { accountId: string; peers?: readonly string[] | undefined }) {
  return (
    <ShortIdentifier
      value={accountId}
      {...(peers ? { peers } : {})}
      labels={{
        copy: m.auth_owned_copy(),
        copied: m.auth_owned_copied(),
        failed: m.auth_owned_copy_failed(),
        inspect: m.auth_connected_inspect_id(),
        collapse: m.auth_connected_hide_id(),
      }}
    />
  );
}

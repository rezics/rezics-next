import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { shortenIdentifier, ShortIdentifier } from '@rezics/ui/short-identifier';
import { UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from './paraglide/messages.js';

/** Only use the identity disclosed by the current Auth read. Never resolve a public profile here. */
export function PrivateAccount({
  accountId,
  email,
  label,
  separateDomain = false,
  fallback,
}: {
  accountId: string;
  email: string | null;
  label?: ReactNode;
  separateDomain?: boolean;
  fallback: ReactNode;
}) {
  const at = email?.lastIndexOf('@') ?? -1;
  const mailbox = email && at > 0 ? email.slice(0, at) : email;
  const domain = email && at > 0 ? email.slice(at) : '';
  return (
    <span className="flex min-w-0 items-center gap-3 text-start wrap-anywhere">
      <AccountAvatar accountId={accountId}>
        {mailbox ? initials(mailbox + ' ' + domain) : <UserRound className="size-5" />}
      </AccountAvatar>
      <span className="grid min-w-0 gap-0.5">
        {label && <span className="text-sm font-normal text-muted-foreground">{label}</span>}
        {mailbox ? (
          <bdi
            dir="ltr"
            className={
              separateDomain ? 'text-[0.9375rem] leading-snug font-medium' : 'text-base leading-snug font-semibold'
            }
          >
            {mailbox}
            <wbr />
            <span className={separateDomain ? 'mt-0.5 block font-semibold' : 'inline-block max-w-full font-medium'}>
              {domain}
            </span>
          </bdi>
        ) : (
          fallback
        )}
      </span>
    </span>
  );
}

export function AccountIdentifier({ accountId, peers }: { accountId: string; peers?: readonly string[] | undefined }) {
  if (peers)
    return (
      <bdi className="text-sm font-normal text-muted-foreground">
        {m.auth_account_identity_account_id({ accountId: shortenIdentifier(accountId, peers) })}
      </bdi>
    );
  return (
    <ShortIdentifier
      value={accountId}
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

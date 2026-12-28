import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ResourceIdentifier } from '../resource-identifier';
import { UserRoundX } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { AccountIdentity } from './reference';

export function AccountReference({
  id,
  label,
  otherId,
}: {
  id: string;
  label: string;
  otherId?: string | null | undefined;
}) {
  return (
    <dl className="flex min-w-0 flex-wrap items-center gap-x-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 max-w-full">
        <ResourceIdentifier value={id} peers={otherId ? [otherId] : []} label={label} />
      </dd>
    </dl>
  );
}

type Target = AccountIdentity & { deleted?: boolean; automated?: boolean; verifiedAs?: string | null };

/** Render only the identity disclosed by this observation. No independent profile lookup. */
export function InterventionIdentity({
  account,
  headingId,
  viewerId,
}: {
  account: Target;
  headingId?: string;
  viewerId?: string | null | undefined;
}) {
  const { handle, id, displayName, deleted } = account;
  const name = deleted
    ? m.access_deleted_account()
    : displayName || (handle ? `@${handle}` : m.lifecycle_unnamed_account());
  const kind =
    account.kind === 'organization'
      ? m.settings_verification_organization()
      : account.automated
        ? m.public_account_automated()
        : account.automated === false
          ? m.settings_verification_person()
          : null;
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 wrap-anywhere">
      <AccountAvatar accountId={deleted ? null : id} organization={account.kind === 'organization'}>
        {deleted ? <UserRoundX aria-hidden className="size-5" /> : initials(name)}
      </AccountAvatar>
      <div>
        <h2 id={headingId} className="text-xl leading-snug font-semibold">
          <bdi>{name}</bdi>
        </h2>
        {!deleted && (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {handle && displayName && <bdi>@{handle}</bdi>}
            {kind && <span>{kind}</span>}
          </div>
        )}
        {!deleted && account.verifiedAs && (
          <p className="text-sm">{m.public_account_verified({ name: account.verifiedAs })}</p>
        )}
      </div>
      {(deleted || !handle) && (
        <div className="col-span-full sm:col-start-2">
          <ResourceIdentifier value={id} label={m.lifecycle_account_id()} peers={viewerId ? [viewerId] : []} />
        </div>
      )}
    </div>
  );
}

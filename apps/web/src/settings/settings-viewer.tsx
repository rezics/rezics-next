import { ResourceIdentifier } from '../resource-identifier';
import { CircleUserRound } from 'lucide-react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { ResourceDetails } from '../resource-details';

export function viewerLabel(accountId: string, handle: string | null | undefined, peers?: readonly string[]) {
  if (handle) return `@${handle}`;
  return shortenIdentifier(accountId, peers);
}

/** The website's current viewer. Auth independently identifies its own signed-in account. */
export function SettingsViewer({
  accountId,
  handle,
  identityId,
  managing,
  displayName,
}: {
  accountId: string;
  handle: string | null | undefined;
  identityId?: string;
  managing?: string;
  displayName?: string | null | undefined;
}) {
  const details = m.lifecycle_identity_details();
  return (
    <div
      data-slot="settings-viewer"
      className="flex min-w-0 max-w-full items-center gap-1 text-sm text-muted-foreground"
    >
      <CircleUserRound aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 wrap-anywhere">
        {managing ? m.managed_signed_in_as() : `${m.managed_your_account()} ·`}{' '}
        {displayName && (
          <>
            <bdi className="font-medium text-foreground">{displayName}</bdi>{' '}
          </>
        )}
        <bdi
          id={identityId}
          dir="ltr"
          className="whitespace-normal text-base font-medium wrap-anywhere text-foreground"
        >
          {handle ? (
            viewerLabel(accountId, handle)
          ) : (
            <ResourceIdentifier value={accountId} peers={managing ? [managing] : []} label={m.managed_your_account()} />
          )}
        </bdi>
      </span>
      {handle && (
        <ResourceDetails label={details} triggerLabel={details}>
          <p className="font-medium">
            <bdi>@{handle}</bdi>
          </p>
          <ResourceIdentifier value={accountId} full label={m.rm_admit_my_account_id()} />
        </ResourceDetails>
      )}
    </div>
  );
}

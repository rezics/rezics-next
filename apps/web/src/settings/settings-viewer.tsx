import { CircleUserRound } from 'lucide-react';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { ResourceDetails } from '../resource-details';

export function viewerLabel(accountId: string, handle: string | null | undefined) {
  if (handle) return `@${handle}`;
  return accountId.length > 12 ? `…${accountId.slice(-8)}` : accountId;
}

/** The website's current viewer. Auth independently identifies its own signed-in account. */
export function SettingsViewer({
  accountId,
  handle,
  identityId,
}: {
  accountId: string;
  handle: string | null | undefined;
  identityId?: string;
}) {
  const details = m.lifecycle_account_id();
  return (
    <div
      data-slot="settings-viewer"
      className="flex min-w-0 max-w-full items-center gap-1 text-sm text-muted-foreground"
    >
      <CircleUserRound aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 wrap-anywhere">
        {m.managed_your_account()} ·{' '}
        <bdi
          id={identityId}
          dir="ltr"
          className="whitespace-normal text-base font-medium wrap-anywhere text-foreground"
        >
          {viewerLabel(accountId, handle)}
        </bdi>
      </span>
      <ResourceDetails label={details} triggerLabel={details}>
        <Textarea
          dir="ltr"
          readOnly
          rows={2}
          aria-label={m.rm_admit_my_account_id()}
          value={accountId}
          className="min-h-11 max-w-md font-mono wrap-anywhere"
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => event.currentTarget.select()}
        />
      </ResourceDetails>
    </div>
  );
}

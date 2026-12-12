import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { localizeHref } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { RealmClaimDate } from './realm-claim-date';

export const claimAction =
  'h-auto min-h-11 min-w-11 max-w-full whitespace-normal text-start [overflow-wrap:anywhere] focus-visible:outline-2';

export function ClaimReturn({ realmId, children }: { realmId?: string; children?: ReactNode }) {
  return (
    <a
      href={localizeHref(realmId ? `/realms/${encodeURIComponent(realmId)}` : '/realms')}
      className="inline-flex min-h-11 max-w-full items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
      {children ?? (realmId ? m.realm_claim_status_back() : m.realms_heading())}
    </a>
  );
}

/** Only events observed for this request belong in its chronology. */
export function ClaimHistory({
  orphanedAt,
  claimEligibleAt,
  requestedAt,
  approvedAt,
  withdrawnAt,
}: {
  orphanedAt: string;
  claimEligibleAt?: string | null | undefined;
  requestedAt: string;
  approvedAt?: string | null;
  withdrawnAt?: string | undefined;
}) {
  const events = [
    [m.realm_claim_orphaned_at(), orphanedAt],
    [m.realm_claim_eligible_at(), claimEligibleAt],
    [m.realm_claim_requested_at(), requestedAt],
    [m.realm_claim_status_approved_at(), approvedAt],
    [m.realm_claim_status_withdrawn_at(), withdrawnAt],
  ] as const;
  return (
    <dl className="min-w-0 text-sm">
      {events.map(([label, date]) =>
        date ? (
          <div
            key={label}
            className="relative grid min-w-0 gap-x-5 gap-y-1 border-s border-border ps-5 pb-5 last:border-transparent last:pb-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
          >
            <dt className="font-medium leading-5 before:absolute before:-start-1 before:top-1.5 before:size-2 before:rounded-full before:bg-muted-foreground">
              {label}
            </dt>
            <dd className="min-w-0">
              <RealmClaimDate className="select-text" value={date} />
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

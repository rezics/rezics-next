import { ArrowLeft, CheckCircle2, Clock3 } from 'lucide-react';
import { RealmClaimDate } from './realm-claim-date';
import { useEffect, useId, useMemo, useSyncExternalStore } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { ManagementField, ManagementReference, ManagementReferences } from './members/management-ui';
import { localizeHref } from '../paraglide/runtime.js';
import { createRealmClaimStatus, type RealmClaimStatusAdapter, type RealmClaimStatusRead } from './realm-claim-status';
import type { RealmClaimCallerLifetime } from './realm-claim-caller-lifetime';

export function RealmClaimStatusView({
  realmId,
  requestId,
  initial,
  adapter,
  load = false,
  ready = true,
  lifetime,
  connectionRevision = 0,
}: {
  realmId: string;
  requestId: string;
  initial: RealmClaimStatusRead;
  adapter: RealmClaimStatusAdapter;
  load?: boolean;
  ready?: boolean;
  lifetime?: RealmClaimCallerLifetime;
  connectionRevision?: number;
}) {
  const id = useId();
  const control = useMemo(
    () => createRealmClaimStatus({ realmId, requestId }, initial, adapter, lifetime),
    [realmId, requestId, adapter, lifetime],
  );
  const snapshot = useSyncExternalStore(control.subscribe, control.getSnapshot, control.getSnapshot);
  useEffect(() => {
    control.reconnect();
    control.observe(initial);
    return () => control.disconnect();
  }, [control, initial]);
  useEffect(() => {
    if (load || (lifetime && connectionRevision > 0)) {
      const ticket = lifetime?.ticket();
      queueMicrotask(() => {
        if (lifetime && ticket !== undefined && !lifetime.owns(ticket)) return;
        void control.refresh();
      });
    }
  }, [control, load, lifetime, connectionRevision]);
  const active = ready && (!lifetime || lifetime.current());
  const state = active
    ? snapshot
    : { read: initial.kind === 'signed-out' ? initial : { kind: 'unavailable' as const }, busy: false };
  const receipt = state.read.kind === 'ready' ? state.read.claimRequest : null;
  const StatusIcon = receipt?.state === 'approved' ? CheckCircle2 : Clock3;
  return (
    <article
      className="mx-auto min-w-0 w-full max-w-3xl space-y-7 px-4 py-8 [overflow-wrap:anywhere] sm:px-6"
      aria-labelledby={`${id}-heading`}
    >
      <a
        className="inline-flex min-h-7 max-w-full items-center text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:hitbox-y-[9px] pointer-coarse:hitbox-y-[9px]"
        href={localizeHref(`/realms/${realmId}`)}
      >
        <ArrowLeft className="me-2 size-4 rtl:rotate-180" aria-hidden />
        {m.realm_claim_status_back()}
      </a>
      <header className="space-y-3 border-b pb-5">
        <h1 id={`${id}-heading`} className="text-3xl font-semibold tracking-tight">
          {m.realm_claim_status_heading()}
        </h1>
        <p className="text-sm leading-7 text-muted-foreground">{m.realm_claim_status_authority()}</p>
      </header>
      <section className="space-y-5" aria-busy={state.busy}>
        {receipt ? (
          <ContentItemFrame
            as="article"
            aria-labelledby={`${id}-case`}
            className="min-w-0 space-y-4 [&>details>summary]:min-h-7 [&>details>summary]:focus-visible:outline-2 [&>details>summary]:focus-visible:outline-offset-2 [&>details>summary]:focus-visible:outline-ring max-md:[&>details>summary]:hitbox-y-[9px] pointer-coarse:[&>details>summary]:hitbox-y-[9px]"
          >
            <ContentItemHeading level={2} id={`${id}-case`} className="flex items-start gap-2 text-xl font-semibold">
              <StatusIcon
                aria-hidden
                className={
                  receipt.state === 'approved'
                    ? 'mt-1 size-5 shrink-0 text-emerald-700 dark:text-emerald-400'
                    : 'mt-1 size-5 shrink-0 text-amber-700 dark:text-amber-400'
                }
              />
              {receipt.state === 'approved' ? m.realm_claim_status_approved() : m.realm_claim_pending()}
            </ContentItemHeading>
            <p className="text-sm leading-7">
              {receipt.state === 'approved'
                ? receipt.currentEpisode
                  ? m.realm_claim_status_approved_help()
                  : m.realm_claim_status_old_episode()
                : receipt.currentEpisode
                  ? m.realm_claim_review_help()
                  : m.realm_claim_status_old_pending()}
            </p>
            {!receipt.currentEpisode && receipt.state === 'pending' ? (
              <p className="text-sm text-muted-foreground">{m.realm_claim_status_old_episode()}</p>
            ) : null}
            <dl className="grid min-w-0 gap-5 border-t pt-5 text-sm sm:grid-cols-2">
              <ManagementField label={m.realm_claim_orphaned_at()}>
                <RealmClaimDate value={receipt.orphanedAt} />
              </ManagementField>
              {receipt.currentEpisode && state.read.kind === 'ready' && state.read.source.claimEligibleAt ? (
                <ManagementField label={m.realm_claim_eligible_at()}>
                  <RealmClaimDate value={state.read.source.claimEligibleAt} />
                </ManagementField>
              ) : null}
              <ManagementField label={m.realm_claim_requested_at()}>
                <RealmClaimDate value={receipt.requestedAt} />
              </ManagementField>
              {receipt.approvedAt ? (
                <ManagementField label={m.realm_claim_status_approved_at()}>
                  <RealmClaimDate value={receipt.approvedAt} />
                </ManagementField>
              ) : null}
            </dl>
            <ManagementReferences label={m.community_management_details_claim_summary()}>
              <ManagementField label={m.realm_claim_reference()}>
                <ManagementReference>{receipt.requestId}</ManagementReference>
              </ManagementField>
            </ManagementReferences>
          </ContentItemFrame>
        ) : (
          <p role="status" className="text-sm leading-7">
            {state.busy
              ? m.realm_claim_status_checking()
              : state.read.kind === 'signed-out'
                ? m.realm_claim_status_signed_out()
                : state.read.kind === 'denied'
                  ? m.realm_claim_status_denied()
                  : state.read.kind === 'closed'
                    ? m.realm_claim_status_closed()
                    : m.realm_claim_status_unavailable()}
          </p>
        )}
        <Button
          variant="outline"
          className="max-w-full whitespace-normal text-start"
          disabled={!active || state.busy}
          onClick={() => void control.refresh()}
        >
          {state.busy ? m.realm_claim_status_checking() : m.realm_claim_status_check_again()}
        </Button>
      </section>
    </article>
  );
}

import { useClaimRead } from './use-claim-read';
import { localizeHref } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useEffect, useId, useMemo, useRef, useSyncExternalStore } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { ManagementField, ManagementReference, ManagementReferences } from './members/management-ui';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { CircleCheck, CircleDashed, CircleMinus, RefreshCw } from 'lucide-react';
import { PageHeading } from '../shell/page-heading';
import { createRealmClaimStatus, type RealmClaimStatusAdapter, type RealmClaimStatusRead } from './realm-claim-status';
import {
  createRealmClaimCallerLifetime,
  useRealmClaimDeparture,
  type RealmClaimCallerLifetime,
} from './realm-claim-caller-lifetime';
import { ClaimHistory, ClaimReturn, claimAction } from './realm-claim-layout';

export function RealmClaimStatusView({
  realmId,
  requestId,
  initial,
  adapter,
  load = false,
  ready = true,
  lifetime: suppliedLifetime,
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
  const lifetime = useMemo(
    () => suppliedLifetime ?? createRealmClaimCallerLifetime(() => true),
    [suppliedLifetime, realmId, requestId, adapter],
  );
  const control = useMemo(
    () => createRealmClaimStatus({ realmId, requestId }, initial, adapter, lifetime),
    [realmId, requestId, adapter, lifetime],
  );
  const snapshot = useSyncExternalStore(control.subscribe, control.getSnapshot, control.getSnapshot);
  useSyncExternalStore(lifetime.subscribe, lifetime.snapshot, lifetime.snapshot);
  useRealmClaimDeparture(lifetime, control, ready);
  useEffect(() => {
    control.reconnect();
    control.observe(initial);
    return () => control.disconnect();
  }, [control, initial]);
  useEffect(() => {
    if (load || connectionRevision > 0) {
      const ticket = lifetime.ticket();
      queueMicrotask(() => {
        if (!lifetime.owns(ticket)) return;
        void control.refresh();
      });
    }
  }, [control, load, lifetime, connectionRevision]);
  const active = ready && lifetime.current();
  const observed = useClaimRead(control, snapshot, active, control.refresh);
  const state = active
    ? observed
    : {
        read: initial.kind === 'signed-out' ? initial : { kind: 'unavailable' as const },
        busy: false,
        outcome: 'idle' as const,
      };
  const receipt = state.read.kind === 'ready' ? state.read.claimRequest : null;
  const canWithdraw = active && adapter.withdraw && receipt?.state === 'pending' && receipt.currentEpisode;
  const confirming = state.outcome === 'confirming';
  const uncertain = state.outcome === 'uncertain';
  const withdrawn = receipt?.state === 'withdrawn';
  const StatusIcon = withdrawn ? CircleMinus : receipt?.state === 'approved' ? CircleCheck : CircleDashed;
  useLoadingFeedback(state.busy, 'activity');
  const cancel = useRef<HTMLButtonElement>(null);
  const withdrawalTrigger = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const restoreTrigger = useRef(false);
  useEffect(() => {
    if (confirming) cancel.current?.focus();
    else if (restoreTrigger.current) {
      restoreTrigger.current = false;
      withdrawalTrigger.current?.focus();
    }
  }, [confirming]);
  function submitWithdrawal() {
    // The confirmation disappears on send. Keep focus on a stable, announced result region.
    result.current?.focus();
    void control.send();
  }
  return (
    <article
      className="mx-auto min-w-0 w-full max-w-2xl space-y-5 pb-10 [overflow-wrap:anywhere] [&_summary]:min-h-11 [&_summary]:min-w-11"
      aria-labelledby={`${id}-heading`}
    >
      <header className="space-y-2">
        {state.read.kind === 'denied' || state.read.kind === 'closed' || state.read.kind === 'signed-out' ? (
          <ClaimReturn />
        ) : (
          <ClaimReturn realmId={realmId} />
        )}
        <PageHeading id={`${id}-heading`}>{m.realm_claim_status_heading()}</PageHeading>
        {receipt && (
          <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {state.read.kind === 'ready' && state.read.realmTitle ? (
              <a
                className="text-base text-foreground font-semibold hover:underline"
                href={localizeHref(`/realms/${realmId}`)}
              >
                <bdi>{state.read.realmTitle}</bdi>
              </a>
            ) : (
              <>
                <span>{m.realm_resource_label()}</span>
                <ResourceIdentifier
                  label={m.realm_resource_label()}
                  value={receipt.realmId}
                  peers={[receipt.requestId]}
                />
              </>
            )}
          </div>
        )}
      </header>
      <section className="space-y-6 border-t pt-5" aria-busy={state.busy}>
        <div
          ref={result}
          tabIndex={-1}
          aria-live="polite"
          className="space-y-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {receipt ? (
            <ContentItemFrame as="article" aria-labelledby={`${id}-case`} className="min-w-0 space-y-2 before:inset-0">
              <ContentItemHeading
                level={2}
                id={`${id}-case`}
                className="flex items-start gap-2 text-xl font-semibold tracking-tight"
              >
                <StatusIcon aria-hidden="true" className="mt-1 size-5 shrink-0" />
                {receipt.state === 'approved'
                  ? m.realm_claim_status_approved()
                  : withdrawn
                    ? m.realm_claim_status_withdrawn()
                    : receipt.currentEpisode
                      ? m.realm_claim_pending()
                      : m.realm_claim_status_previous()}
              </ContentItemHeading>
              <p className="text-sm leading-7">
                {receipt.state === 'approved'
                  ? receipt.currentEpisode
                    ? m.realm_claim_status_approved_help()
                    : m.realm_claim_status_old_episode()
                  : withdrawn
                    ? m.realm_claim_status_withdrawn_help()
                    : receipt.currentEpisode
                      ? m.realm_claim_review_help()
                      : m.realm_claim_status_old_pending()}
              </p>
            </ContentItemFrame>
          ) : uncertain ? (
            <p role="status">{m.realm_claim_withdraw_uncertain()}</p>
          ) : state.outcome === 'withdrawn' ? (
            <p role="status">{m.realm_claim_status_withdrawn()}</p>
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
        </div>
        <div className="space-y-3">
          {confirming && receipt ? (
            <div id={`${id}-withdraw`} className="space-y-2">
              <p>{m.realm_claim_withdraw_confirmation()}</p>
              {state.read.kind === 'ready' && state.read.realmTitle && (
                <bdi className="font-medium">{state.read.realmTitle}</bdi>
              )}
              <ManagementReference label={m.realm_claim_reference()}>{receipt.requestId}</ManagementReference>
            </div>
          ) : null}
          {uncertain && receipt ? <p role="status">{m.realm_claim_withdraw_uncertain()}</p> : null}
          {state.outcome === 'conflict' ? <p role="status">{m.realm_claim_withdraw_conflict()}</p> : null}
          <div className="flex flex-wrap gap-3">
            {confirming ? (
              <>
                <Button
                  className={claimAction}
                  variant="destructive"
                  aria-describedby={`${id}-withdraw`}
                  onClick={submitWithdrawal}
                >
                  {m.realm_claim_withdraw_confirm()}
                </Button>
                <Button
                  ref={cancel}
                  className={claimAction}
                  variant="outline"
                  onClick={() => {
                    restoreTrigger.current = true;
                    control.cancelWithdrawal();
                  }}
                >
                  {m.realm_claim_withdraw_cancel()}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  className={claimAction}
                  disabled={!active || (state.busy && !receipt)}
                  aria-disabled={!active || state.busy}
                  onClick={() => void control.refresh()}
                >
                  <RefreshCw aria-hidden="true" className={state.busy ? 'motion-safe:animate-spin' : ''} />
                  {state.busy ? m.realm_claim_status_checking() : m.realm_claim_status_check_again()}
                </Button>
                {canWithdraw && !uncertain ? (
                  <Button
                    ref={withdrawalTrigger}
                    className={claimAction}
                    variant="ghost"
                    disabled={state.busy}
                    onClick={control.prepareWithdrawal}
                  >
                    {m.realm_claim_withdraw()}
                  </Button>
                ) : null}
                {uncertain ? (
                  <Button className={claimAction} variant="outline" disabled={state.busy} onClick={submitWithdrawal}>
                    {m.realm_claim_withdraw_retry()}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
        {receipt ? (
          <div className="min-w-0 space-y-5 border-t pt-6">
            <ClaimHistory
              orphanedAt={receipt.orphanedAt}
              claimEligibleAt={
                receipt.currentEpisode && state.read.kind === 'ready' ? state.read.source.claimEligibleAt : null
              }
              requestedAt={receipt.requestedAt}
              approvedAt={receipt.approvedAt}
              withdrawnAt={withdrawn ? receipt.withdrawnAt : undefined}
            />
            <ManagementReferences label={m.community_management_details_claim_summary()}>
              <div className="min-w-0 space-y-1">
                <dt className="text-xs font-medium text-muted-foreground">{m.realm_claim_reference()}</dt>
                <dd>
                  <ManagementReference full label={m.realm_claim_reference()}>
                    {receipt.requestId}
                  </ManagementReference>
                </dd>
                <dd className="leading-relaxed text-muted-foreground">{m.rwclaimvisit_reference_help()}</dd>
              </div>
              <ManagementField label={m.realm_review_realm()}>
                <ManagementReference full label={m.realm_resource_label()}>
                  {receipt.realmId}
                </ManagementReference>
              </ManagementField>
            </ManagementReferences>
          </div>
        ) : null}
      </section>
    </article>
  );
}

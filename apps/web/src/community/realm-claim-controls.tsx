import { useClaimRead } from './use-claim-read';
import { ResourceDetails } from '../resource-details';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import {
  createRealmClaim,
  sameRealmClaimSource,
  mayRequestRealmClaim,
  mayRetryRealmClaim,
  type RealmClaimAdapter,
  type RealmClaimRead,
  type RealmClaimState,
} from './realm-claim';
import {
  createRealmClaimCallerLifetime,
  useRealmClaimDeparture,
  type RealmClaimCallerLifetime,
} from './realm-claim-caller-lifetime';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';
import { RealmClaimDate } from './realm-claim-date';
import { ClaimHistory, claimAction } from './realm-claim-layout';

/** The same management region is mounted in Space/Realm home and Pattern stories. */
export function RealmClaimControls(props: RealmClaimControlsProps) {
  return (
    <AuthoringDepartureBoundary sessionBound={false}>
      <RealmClaimControlsContent {...props} />
    </AuthoringDepartureBoundary>
  );
}

type RealmClaimControlsProps = {
  realmId: string;
  initial: RealmClaimRead;
  adapter: RealmClaimAdapter;
  returnTo: string;
  ready?: boolean;
  load?: boolean;
  onRead?: (read: RealmClaimRead) => void;
  recoveryOnly?: boolean;
  lifetime?: RealmClaimCallerLifetime;
  connectionRevision?: number;
};

// A previous submission can identify the exact request, but cannot replace a later personal read.
function currentReceipt(state: RealmClaimState) {
  if (state.recovered) return state.recovered;
  return state.recovery === 'submitted' || state.recovery === 'unused' ? state.request : null;
}

function RealmClaimControlsContent({
  realmId,
  initial,
  adapter,
  returnTo,
  ready = true,
  load = false,
  onRead,
  recoveryOnly = false,
  lifetime: suppliedLifetime,
  connectionRevision = 0,
}: RealmClaimControlsProps) {
  const id = useId();
  const lifetime = useMemo(
    () => suppliedLifetime ?? createRealmClaimCallerLifetime(() => true),
    [suppliedLifetime, realmId, adapter],
  );
  const control = useMemo(
    () => createRealmClaim(realmId, initial, adapter, undefined, lifetime),
    [realmId, adapter, lifetime],
  );
  const snapshot = useSyncExternalStore(control.subscribe, control.getSnapshot, control.getSnapshot);
  const active = ready && lifetime.current();
  const state = useClaimRead(control, snapshot, active, control.refresh);
  const lifetimeRevision = useSyncExternalStore(lifetime.subscribe, lifetime.snapshot, lifetime.snapshot);
  useRealmClaimDeparture(lifetime, control, ready);
  const [copy, setCopy] = useState<{
    control: typeof control;
    request: object;
    read: RealmClaimRead;
    lifetime: RealmClaimCallerLifetime;
    state: 'copied' | 'failed';
  } | null>(null);
  const copyAttempt = useRef(0);
  const copyContext = useRef({ control, lifetime });
  copyContext.current = { control, lifetime };
  const copyButton = useRef<HTMLButtonElement>(null);
  const copyFallback = useRef<HTMLInputElement>(null);
  const copyFocus = useRef<{
    trigger: HTMLButtonElement;
    canPublish: () => boolean;
    cancel: () => void;
  } | null>(null);
  const pageSnapshot = initial.kind === 'ready' ? initial.snapshot : null;
  const pageKind = initial.kind;
  useEffect(() => {
    control.reconnect();
    return () => {
      copyAttempt.current++;
      control.disconnect();
    };
  }, [control]);
  useEffect(() => {
    if (pageSnapshot) control.observePage(pageSnapshot);
    else if (pageKind !== 'ready') control.observeUnavailable({ kind: pageKind });
  }, [control, pageSnapshot, pageKind]);
  useEffect(() => {
    if (load || (lifetime && connectionRevision > 0)) {
      const ticket = lifetime?.ticket();
      queueMicrotask(() => {
        if (lifetime && ticket !== undefined && !lifetime.owns(ticket)) return;
        void control.refresh();
      });
    }
  }, [control, load, lifetime, connectionRevision]);
  useEffect(() => {
    onRead?.(control.getSnapshot().read);
  }, [control, state.read, onRead, pageSnapshot]);
  const current = state.read.kind === 'ready' && state.read.snapshot.realmId === realmId ? state.read : null;
  const orphan = current?.snapshot.ownershipState === 'orphaned' ? current.snapshot : null;
  const suppliedReceipt = state.recovered ?? state.request;
  const receipt = active && suppliedReceipt?.realmId === realmId ? suppliedReceipt : null;
  const linkedReceipt = !state.busy && current?.admission === 'allowed' ? receipt : null;
  const request =
    orphan && linkedReceipt && linkedReceipt.orphanedAt === orphan.orphanedAt && linkedReceipt === currentReceipt(state)
      ? linkedReceipt
      : null;
  const owned = current?.snapshot.ownershipState === 'owned';
  const lookupUnavailable =
    !state.busy &&
    orphan &&
    current?.admission === 'allowed' &&
    (state.recovery === 'unavailable' ||
      state.recovery === 'unchecked' ||
      (state.recovery === 'none' && state.outcome === 'pending'));
  const canRetry = mayRetryRealmClaim(state);
  const receiptHeading = useRef<HTMLHeadingElement>(null);
  const receiptFocus = useRef<{
    control: typeof control;
    lifetime: RealmClaimCallerLifetime;
    ticket: number;
    read: RealmClaimRead;
    orphanedAt: string | null;
    intent: typeof state.intent;
    trigger: HTMLButtonElement;
    cancel: () => void;
  } | null>(null);
  function activateClaim(event: MouseEvent<HTMLButtonElement>, action: () => Promise<void>) {
    receiptFocus.current?.cancel();
    const trigger = event.currentTarget;
    const document = trigger.ownerDocument;
    if (active && orphan && event.detail === 0 && document.activeElement === trigger) {
      const pending = {
        control,
        lifetime,
        ticket: lifetime.ticket(),
        read: state.read,
        orphanedAt: orphan.orphanedAt,
        intent: state.intent,
        trigger,
        cancel,
      };
      function cancel() {
        if (receiptFocus.current === pending) receiptFocus.current = null;
        document.removeEventListener('focusin', moved, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.defaultView?.removeEventListener('blur', cancel);
      }
      function moved(event: FocusEvent) {
        if (event.target !== trigger) cancel();
      }
      receiptFocus.current = pending;
      document.addEventListener('focusin', moved, true);
      document.addEventListener('pointerdown', cancel, true);
      document.defaultView?.addEventListener('blur', cancel);
    }
    void action();
    // submit creates the immutable intent synchronously; retry keeps that same intent.
    if (receiptFocus.current) receiptFocus.current.intent = control.getSnapshot().intent;
  }
  useEffect(() => () => receiptFocus.current?.cancel(), [control, lifetime]);
  useEffect(() => {
    const pending = receiptFocus.current;
    if (!pending) return;
    if (
      !active ||
      pending.control !== control ||
      pending.lifetime !== lifetime ||
      !lifetime.owns(pending.ticket) ||
      (pending.read !== state.read &&
        !(
          state.recovered &&
          pending.read.kind === 'ready' &&
          orphan &&
          sameRealmClaimSource(pending.read.snapshot, orphan)
        )) ||
      pending.orphanedAt !== orphan?.orphanedAt ||
      !pending.intent ||
      pending.intent !== state.intent
    ) {
      pending.cancel();
      return;
    }
    if (state.busy) return;
    pending.cancel();
    if (!request || state.outcome !== 'pending' || control.getSnapshot() !== state || pending.trigger.isConnected)
      return;
    const document = pending.trigger.ownerDocument;
    // Removal may leave focus on body. Any deliberate movement has already cancelled the handoff.
    if (document.activeElement === document.body || document.activeElement === pending.trigger) {
      receiptHeading.current?.focus();
    }
  }, [active, control, lifetime, lifetimeRevision, state, orphan, request]);
  const copyState =
    copy?.control === control && copy.request === request && copy.read === state.read && copy.lifetime === lifetime
      ? copy.state
      : 'idle';
  useEffect(() => {
    if (copy && copyState === 'idle') setCopy(null);
  }, [copy, copyState, lifetimeRevision]);
  function retainCopyFocus(event: MouseEvent<HTMLButtonElement>, canPublish: () => boolean) {
    const trigger = event.currentTarget;
    const document = trigger.ownerDocument;
    if (!active || event.detail !== 0 || document.activeElement !== trigger || !trigger.closest('[role="dialog"]'))
      return;
    const pending = { trigger, canPublish, cancel };
    let unsubscribe: (() => void) | undefined;
    function cancel() {
      if (copyFocus.current === pending) copyFocus.current = null;
      unsubscribe?.();
      trigger.removeEventListener('blur', cancel);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', keydown, true);
      document.defaultView?.removeEventListener('blur', cancel);
    }
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Tab') cancel();
    }
    copyFocus.current = pending;
    trigger.addEventListener('blur', cancel);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', keydown, true);
    document.defaultView?.addEventListener('blur', cancel);
    // Observe intermediate retirement too, even if a later read restores the same objects.
    unsubscribe = control.subscribe(() => {
      if (!canPublish()) cancel();
    });
    if (copyFocus.current !== pending) unsubscribe();
  }
  useEffect(() => () => copyFocus.current?.cancel(), [control, lifetime]);
  useEffect(() => {
    const pending = copyFocus.current;
    if (!pending) return;
    if (
      !active ||
      !pending.canPublish() ||
      !pending.trigger.isConnected ||
      pending.trigger.ownerDocument.activeElement !== pending.trigger ||
      !pending.trigger.closest('[role="dialog"]')
    ) {
      pending.cancel();
      return;
    }
    if (copyState === 'failed') {
      pending.cancel();
      copyFallback.current?.focus();
      copyFallback.current?.select();
    } else if (copyState === 'copied') pending.cancel();
  }, [active, copy, copyState, control, lifetime, lifetimeRevision, state, request]);
  if (recoveryOnly && !orphan && !state.intent) return null;
  return (
    <section aria-labelledby={`${id}-heading`} aria-busy={state.busy}>
      <ContentItemFrame
        as="div"
        data-slot="content-item-frame"
        className="w-full min-w-0 space-y-4 p-4 [overflow-wrap:anywhere] before:inset-0 sm:p-6"
      >
        <header className={request ? 'sr-only' : 'min-w-0 space-y-2'}>
          <ContentItemHeading level={2} id={`${id}-heading`} className="text-lg font-semibold">
            {m.realm_claim_heading()}
          </ContentItemHeading>
          {owned || !orphan ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {owned ? m.realm_claim_owned() : m.realm_claim_unavailable()}
            </p>
          ) : null}
        </header>
        {orphan && !request ? (
          <div className="min-w-0 space-y-3 text-sm leading-relaxed">
            <p>{m.realm_claim_orphaned()}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{m.realm_claim_eligibility()}</p>
            {orphan.orphanedAt && orphan.claimEligibleAt ? (
              <dl className="grid min-w-0 gap-4 text-sm sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <dt className="text-muted-foreground">{m.realm_claim_orphaned_at()}</dt>
                  <dd>
                    <RealmClaimDate value={orphan.orphanedAt} />
                  </dd>
                </div>
                <div className="min-w-0 space-y-1">
                  <dt className="text-muted-foreground">{m.realm_claim_eligible_at()}</dt>
                  <dd>
                    <RealmClaimDate value={orphan.claimEligibleAt} />
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>
        ) : null}
        <div className="min-w-0 space-y-4">
          {request ? (
            <div role="status" className="space-y-2">
              <h3
                ref={receiptHeading}
                tabIndex={-1}
                className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                {request.state === 'approved'
                  ? m.realm_claim_status_approved()
                  : request.state === 'withdrawn'
                    ? m.realm_claim_status_withdrawn()
                    : m.realm_claim_pending()}
              </h3>
              <p className="text-sm leading-relaxed">
                {request.state === 'approved'
                  ? m.realm_claim_status_approved_help()
                  : request.state === 'withdrawn'
                    ? m.realm_claim_status_withdrawn_help()
                    : m.realm_claim_review_help()}
              </p>
            </div>
          ) : null}
          {current?.admission === 'unavailable' ? (
            <p role="status" className="text-sm">
              {m.realm_claim_admission_unavailable()}
            </p>
          ) : null}
          {lookupUnavailable ? (
            <p role="status" className="text-sm">
              {canRetry ? m.realm_claim_status_recovery_unknown() : m.rwclaimvisit_lookup()}
            </p>
          ) : null}
          {active && state.outcome === 'uncertain' && !lookupUnavailable ? (
            <p role="alert" className="text-sm">
              {m.realm_claim_uncertain()}
            </p>
          ) : null}
          {active && state.outcome === 'conflict' ? (
            <p role="alert" className="text-sm">
              {m.realm_claim_conflict()}
            </p>
          ) : null}
          {(active && state.outcome === 'refused') || current?.admission === 'denied' ? (
            <p role="alert" className="text-sm">
              {state.outcome === 'refused' ? m.realm_claim_refused() : m.rwclaimvisit_denied()}
            </p>
          ) : null}
          {orphan && current?.admission === 'signed-out' ? (
            <Button
              className={claimAction}
              nativeButton={false}
              render={<a href={`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`} />}
            >
              {m.realm_claim_sign_in()}
            </Button>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {linkedReceipt ? (
              <Button
                className={claimAction}
                nativeButton={false}
                render={<a href={localizeHref(`/realms/${realmId}/claim-requests/${linkedReceipt.requestId}`)} />}
              >
                {m.realm_claim_status_open()}
              </Button>
            ) : null}
            {current?.admission === 'allowed' && mayRequestRealmClaim(state) ? (
              <Button
                className={claimAction}
                disabled={!ready}
                onClick={(event) => activateClaim(event, control.submit)}
              >
                {m.realm_claim_request()}
              </Button>
            ) : null}
            {current?.admission === 'allowed' && canRetry ? (
              <Button
                className={claimAction}
                disabled={!ready}
                onClick={(event) => activateClaim(event, control.retry)}
              >
                {m.realm_claim_retry()}
              </Button>
            ) : null}
            {state.reviewed && state.intent && (state.outcome === 'conflict' || state.outcome === 'refused') ? (
              <Button variant="outline" className={claimAction} disabled={state.busy} onClick={() => control.review()}>
                {m.realm_claim_review_current()}
              </Button>
            ) : null}
            <Button
              variant="outline"
              className={claimAction}
              disabled={!ready}
              aria-disabled={!ready || state.busy}
              onClick={() => void control.refresh()}
            >
              {state.busy ? m.realm_claim_working() : m.realm_claim_refresh()}
            </Button>
          </div>
        </div>
        {request ? (
          <div className="min-w-0 space-y-3 border-t pt-3 text-sm">
            <ClaimHistory
              orphanedAt={request.orphanedAt}
              claimEligibleAt={orphan?.claimEligibleAt}
              requestedAt={request.requestedAt}
              approvedAt={request.state === 'approved' ? request.approvedAt : null}
              withdrawnAt={request.state === 'withdrawn' ? request.withdrawnAt : undefined}
            />
            <ResourceDetails
              key={request.requestId}
              label={m.community_management_details_claim_summary()}
              onOpenChange={(open) => {
                if (!open) copyFocus.current?.cancel();
              }}
            >
              <div className="space-y-3 pt-2">
                <dl className="space-y-1 text-sm">
                  <div>
                    <dt className="text-muted-foreground">{m.realm_claim_reference()}</dt>
                    <dd dir="ltr" className="select-all break-all font-mono">
                      {request.requestId}
                    </dd>
                  </div>
                </dl>
                <p className="text-sm leading-relaxed text-muted-foreground">{m.rwclaimvisit_reference_help()}</p>
                <Button
                  ref={copyButton}
                  variant="outline"
                  className={claimAction}
                  onClick={async (event) => {
                    copyFocus.current?.cancel();
                    const read = state.read;
                    const ticket = lifetime.ticket();
                    const attempt = ++copyAttempt.current;
                    const canPublish = () => {
                      const latest = control.getSnapshot();
                      return (
                        copyAttempt.current === attempt &&
                        copyContext.current.control === control &&
                        copyContext.current.lifetime === lifetime &&
                        lifetime.owns(ticket) &&
                        latest.read === read &&
                        !latest.busy &&
                        latest.read.kind === 'ready' &&
                        latest.read.admission === 'allowed' &&
                        latest.read.snapshot.realmId === realmId &&
                        latest.read.snapshot.ownershipState === 'orphaned' &&
                        latest.read.snapshot.orphanedAt === request.orphanedAt &&
                        currentReceipt(latest) === request &&
                        request.realmId === realmId
                      );
                    };
                    setCopy(null);
                    if (!canPublish()) return;
                    retainCopyFocus(event, canPublish);
                    try {
                      await navigator.clipboard.writeText(request.requestId);
                      if (canPublish()) setCopy({ control, request, read, lifetime, state: 'copied' });
                    } catch {
                      if (canPublish()) setCopy({ control, request, read, lifetime, state: 'failed' });
                    }
                  }}
                >
                  {m.realm_claim_copy()}
                </Button>
                {copyState !== 'idle' ? (
                  <p role="status">{copyState === 'copied' ? m.realm_claim_copied() : m.realm_claim_copy_failed()}</p>
                ) : null}
                {copyState === 'failed' ? (
                  <div className="space-y-2">
                    <label htmlFor={`${id}-claim-reference-copy`} className="block font-medium">
                      {m.realm_claim_copy_fallback_label()}
                    </label>
                    <Input
                      ref={copyFallback}
                      id={`${id}-claim-reference-copy`}
                      aria-label={m.realm_claim_copy_fallback_label()}
                      className="font-mono select-all"
                      readOnly
                      value={request.requestId}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <Button
                      variant="outline"
                      className={claimAction}
                      onClick={() => {
                        copyFocus.current?.cancel();
                        setCopy(null);
                        copyButton.current?.focus();
                      }}
                    >
                      {m.realm_claim_copy_close()}
                    </Button>
                  </div>
                ) : null}
              </div>
            </ResourceDetails>
            <p className="leading-relaxed text-muted-foreground">{m.realm_claim_orphaned()}</p>
          </div>
        ) : null}
      </ContentItemFrame>
    </section>
  );
}

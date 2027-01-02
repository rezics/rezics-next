import { useSparseNavigation } from '../search/use-sparse-navigation';
import { useClaimRead } from './use-claim-read';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ResourceIdentifier } from '../resource-identifier';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { ArrowRight, Check, RefreshCw } from 'lucide-react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { staffHref } from '../staff/address';
import { localizeHref } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { m } from '../paraglide/messages.js';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ClaimHistory, ClaimReturn, claimAction } from './realm-claim-layout';
import {
  ManagementField,
  ManagementReference as Reference,
  ManagementReferences,
  ManagementReview,
} from './members/management-ui';
import {
  createRealmClaimReview,
  type RealmClaimReviewAdapter,
  type RealmClaimReviewRead,
  type RealmClaimReviewRequest,
} from './realm-claim-review';
import {
  createRealmClaimCallerLifetime,
  useRealmClaimDeparture,
  type RealmClaimCallerLifetime,
} from './realm-claim-caller-lifetime';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';
import { RealmClaimDate } from './realm-claim-date';

type FocusIntent =
  | { kind: 'queue'; ticket: number }
  | { kind: 'review'; ticket: number; request: RealmClaimReviewRequest }
  | { kind: 'cancel'; ticket: number; request: RealmClaimReviewRequest; read: RealmClaimReviewRead }
  | { kind: 'approval'; ticket: number; request: RealmClaimReviewRequest; action: 'confirm' | 'retry' | 'inspect' };

function sameRequest(a: RealmClaimReviewRequest, b: RealmClaimReviewRequest) {
  return (
    a.realmId === b.realmId &&
    a.requestId === b.requestId &&
    a.claimantAccountId === b.claimantAccountId &&
    a.state === b.state &&
    a.orphanedAt === b.orphanedAt &&
    a.claimEligibleAt === b.claimEligibleAt &&
    a.requestedAt === b.requestedAt
  );
}

function ClaimReferences({ realmId, requestId }: { realmId: string; requestId: string }) {
  const peers = [realmId, requestId];
  return (
    <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
      <ManagementField label={m.realm_review_realm()}>
        <ResourceIdentifier label={m.realm_review_realm()} value={realmId} peers={peers} />
      </ManagementField>
      <ManagementField label={m.realm_claim_reference()}>
        <ResourceIdentifier label={m.realm_claim_reference()} value={requestId} peers={peers} />
      </ManagementField>
    </dl>
  );
}

function ReferenceDetails({
  realmId,
  requestId,
  showDates,
  claimant,
}: {
  realmId: string;
  requestId: string;
  showDates?: boolean;
  claimant: RealmClaimReviewRequest | undefined;
}) {
  return (
    <ManagementReferences label={m.community_management_details_claim_summary()}>
      {claimant ? (
        <ManagementField label={m.rw_claims_claimant()}>
          <ClaimantName request={claimant} full />
          <Reference full label={m.rw_claims_claimant()}>
            {claimant.claimantAccountId}
          </Reference>
        </ManagementField>
      ) : null}
      <ManagementField label={m.realm_review_realm()}>
        <Reference full label={m.realm_resource_label()}>
          {realmId}
        </Reference>
      </ManagementField>
      <ManagementField label={m.realm_claim_reference()}>
        <Reference full label={m.realm_claim_reference()}>
          {requestId}
        </Reference>
      </ManagementField>
      {showDates && claimant ? (
        <>
          <ManagementField label={m.realm_claim_orphaned_at()}>
            <RealmClaimDate value={claimant.orphanedAt} />
          </ManagementField>
          <ManagementField label={m.realm_claim_eligible_at()}>
            <RealmClaimDate value={claimant.claimEligibleAt} />
          </ManagementField>
        </>
      ) : null}
    </ManagementReferences>
  );
}
function claimantHandle(href: string) {
  try {
    return decodeURIComponent(href.slice(1));
  } catch {
    return href.slice(1);
  }
}

function ClaimantName({ request, full }: { request: RealmClaimReviewRequest; full?: boolean }) {
  const label =
    request.claimant?.label.trim() && request.claimant.label !== 'Claimant'
      ? request.claimant.label
      : m.rw_claims_claimant();
  const name = <bdi className={full ? undefined : 'line-clamp-2'}>{label}</bdi>;
  return request.claimant?.href ? (
    <a
      href={request.claimant.href}
      className="block w-fit max-w-full content-center hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {name}
      {label !== claimantHandle(request.claimant.href) && (
        <bdi className="block text-sm font-normal text-muted-foreground">{claimantHandle(request.claimant.href)}</bdi>
      )}
    </a>
  ) : (
    name
  );
}
function ClaimantIdentity({ request, id }: { request: RealmClaimReviewRequest; id?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {request.claimant?.label.trim() && request.claimant.label !== 'Claimant' && (
        <AccountAvatar size="default" accountId={request.claimantAccountId}>
          {initials(request.claimant.label)}
        </AccountAvatar>
      )}
      <span className="min-w-0" id={id}>
        <ClaimantName request={request} />
      </span>
    </span>
  );
}

function RequestDetails({
  request,
  rowDetailsId,
  peers = [],
  ambiguous = false,
  hideIdentity = false,
}: {
  request: RealmClaimReviewRequest;
  rowDetailsId?: string;
  peers?: string[];
  ambiguous?: boolean;
  hideIdentity?: boolean;
}) {
  const compact = !!rowDetailsId;
  return (
    <div className="@container w-full min-w-0 space-y-3">
      {!compact && !hideIdentity ? (
        <p className="font-medium">
          <ClaimantIdentity request={request} />
        </p>
      ) : null}
      <dl
        id={rowDetailsId}
        className={
          compact ? 'flex min-w-0 flex-wrap gap-x-2 items-center [&_dt]:sr-only text-muted-foreground' : 'min-w-0'
        }
      >
        {(!request.claimant?.href || ambiguous) && (
          <ManagementField label={m.realm_review_claimant()}>
            <ResourceIdentifier label={m.rw_claims_claimant()} value={request.claimantAccountId} peers={peers} />
          </ManagementField>
        )}
        {compact ? (
          <ManagementField label={m.realm_claim_requested_at()}>
            <RealmClaimDate compact className="content-center min-h-9 text-pretty" value={request.requestedAt} />
          </ManagementField>
        ) : null}
      </dl>
      {!compact ? <ClaimHistory {...request} /> : null}
    </div>
  );
}

/** A page region inside AppShell's single main, shared by the route and review stories. */
export function RealmClaimReviewView(props: RealmClaimReviewViewProps) {
  return (
    <AuthoringDepartureBoundary sessionBound={false}>
      <RealmClaimReviewContent {...props} />
    </AuthoringDepartureBoundary>
  );
}

type RealmClaimReviewViewProps = {
  realmId: string;
  initial: RealmClaimReviewRead;
  adapter: RealmClaimReviewAdapter;
  ready?: boolean;
  load?: boolean;
  lifetime?: RealmClaimCallerLifetime;
  connectionRevision?: number;
};

function RealmClaimReviewContent({
  realmId,
  initial,
  adapter,
  ready = true,
  load = false,
  lifetime: suppliedLifetime,
  connectionRevision = 0,
}: RealmClaimReviewViewProps) {
  const id = useId();
  const lifetime = useMemo(
    () => suppliedLifetime ?? createRealmClaimCallerLifetime(() => true),
    [suppliedLifetime, realmId, initial, adapter],
  );
  const control = useMemo(
    () => createRealmClaimReview(realmId, initial, adapter, undefined, lifetime),
    [realmId, initial, adapter, lifetime],
  );
  const snapshot = useSyncExternalStore(control.subscribe, control.getSnapshot, control.getSnapshot);
  useSyncExternalStore(lifetime.subscribe, lifetime.snapshot, lifetime.snapshot);
  const queueBoundary = useRef<HTMLHeadingElement>(null);
  const retryPageButton = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<FocusIntent | null>(null);
  const selectedReviewButton = useRef<HTMLButtonElement>(null);
  const confirmationBoundary = useRef<HTMLElement>(null);
  const receiptBoundary = useRef<HTMLDivElement>(null);
  const recoveryBoundary = useRef<HTMLElement>(null);
  const inspectionButton = useRef<HTMLButtonElement>(null);
  const approvalRetryButton = useRef<HTMLButtonElement>(null);
  const setRecoveryBoundary = (node: HTMLElement | null) => {
    recoveryBoundary.current = node;
  };
  // An admitted row is operable as soon as it mounts, before passive effects run.
  useLayoutEffect(() => {
    const cancel = () => {
      pendingFocus.current = null;
    };
    const cancelOnTab = (event: KeyboardEvent) => {
      if (event.key === 'Tab') cancel();
    };
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancelOnTab, true);
    window.addEventListener('blur', cancel);
    return () => {
      cancel();
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancelOnTab, true);
      window.removeEventListener('blur', cancel);
    };
  }, [control, load, lifetime, connectionRevision]);
  useRealmClaimDeparture(lifetime, control, ready);
  useEffect(() => {
    control.reconnect();
    if (load || (lifetime && connectionRevision > 0)) {
      const ticket = lifetime?.ticket();
      queueMicrotask(() => {
        if (lifetime && ticket !== undefined && !lifetime.owns(ticket)) return;
        void control.loadInitial();
      });
    }
    return () => control.disconnect();
  }, [control, load, lifetime, connectionRevision]);
  const active = ready && (!lifetime || lifetime.current());
  const hidden: typeof snapshot = {
    read: { kind: 'unavailable' },
    cursor: undefined,
    intent: null,
    receipt: null,
    inspection: null,
    recoveryReady: false,
    outcome: 'refused',
    busy: false,
  };
  const observed = useClaimRead(
    control,
    snapshot,
    active,
    snapshot.outcome === 'uncertain' ? control.inspectOriginal : control.refresh,
  );
  const state = active ? observed : hidden;
  const page = state.read.kind === 'ready' ? state.read.page : null;
  const available = state.outcome === 'idle' || (state.outcome === 'conflict' && !state.intent);
  const { pending, cycle } = useSparseNavigation({
    cursor: state.cursor ?? null,
    next: page && !page.claimRequests.length && available && !state.busy ? page.next : null,
    replace: () => {
      if (control.getSnapshot() === state) void control.next();
    },
  });
  useLoadingFeedback(state.busy || pending, 'activity');
  useLayoutEffect(() => {
    const intent = pendingFocus.current;
    if (!intent) return;
    if (!active || !lifetime.owns(intent.ticket)) {
      pendingFocus.current = null;
      return;
    }
    if (state.busy || pending) return;
    if (intent.kind === 'queue') {
      pendingFocus.current = null;
      if (state.read.kind === 'ready' && state.outcome === 'approved') receiptBoundary.current?.focus();
      else if (state.read.kind === 'ready') queueBoundary.current?.focus();
      else (retryPageButton.current ?? refreshButton.current ?? recoveryBoundary.current)?.focus();
      return;
    }
    if (intent.kind === 'review') {
      if (state.outcome === 'confirming' && state.intent && sameRequest(state.intent.source, intent.request)) {
        pendingFocus.current = null;
        confirmationBoundary.current?.focus();
      } else {
        pendingFocus.current = null;
        recoveryBoundary.current?.focus();
      }
      return;
    }
    if (intent.kind === 'cancel') {
      pendingFocus.current = null;
      const requestIsCurrent =
        state.read.kind === 'ready' &&
        state.read.page.claimRequests.some((request) => sameRequest(request, intent.request));
      if (state.outcome === 'idle' && !state.intent && state.read === intent.read && requestIsCurrent)
        selectedReviewButton.current?.focus();
      else queueBoundary.current?.focus();
      return;
    }
    if (!state.intent || !sameRequest(state.intent.source, intent.request)) {
      pendingFocus.current = null;
      if (!state.intent && (state.outcome === 'refused' || state.outcome === 'conflict'))
        recoveryBoundary.current?.focus();
      return;
    }
    if (
      intent.action === 'retry' &&
      state.outcome === 'uncertain' &&
      state.read.kind !== 'ready' &&
      approvalRetryButton.current
    ) {
      pendingFocus.current = null;
      return;
    }
    pendingFocus.current = null;
    if (state.outcome === 'approved' && receiptBoundary.current) {
      receiptBoundary.current.focus();
      receiptBoundary.current.scrollIntoView?.({ block: 'nearest' });
    } else if (state.outcome === 'uncertain')
      (
        approvalRetryButton.current ??
        inspectionButton.current ??
        recoveryBoundary.current ??
        retryPageButton.current ??
        refreshButton.current
      )?.focus();
    else if (state.outcome === 'approved') recoveryBoundary.current?.focus();
    else if (state.outcome === 'conflict' || state.outcome === 'refused') {
      (recoveryBoundary.current ?? retryPageButton.current ?? refreshButton.current)?.focus();
    }
  }, [active, lifetime, state, pending]);
  function rememberQueueActivation(detail: number) {
    pendingFocus.current = detail === 0 ? { kind: 'queue', ticket: lifetime.ticket() } : null;
  }
  const confirming = page && state.outcome === 'confirming' ? state.intent : null;
  const denied = state.read.kind === 'denied' || state.read.kind === 'signed-out' || state.read.kind === 'closed';
  const canRestart =
    state.read.kind === 'invalid-cursor' ||
    state.read.kind === 'stale-cursor' ||
    (state.read.kind === 'unavailable' && state.outcome !== 'conflict');
  const receipt = !denied && state.outcome === 'approved' ? state.receipt : null;
  const editable = active && !state.busy && !pending && available;
  const context = page?.realmPresentation?.state === 'available' ? page.realmPresentation : null;
  const showQueue = !confirming && !receipt && state.outcome !== 'sending' && state.outcome !== 'uncertain';
  const showFailure =
    !page &&
    !receipt &&
    state.outcome !== 'sending' &&
    (denied || (state.outcome !== 'uncertain' && (state.outcome !== 'conflict' || canRestart)));
  const refreshQueue = (
    <Button
      ref={refreshButton}
      variant="outline"
      className={claimAction}
      disabled={!active}
      aria-disabled={state.busy}
      onClick={(event) => {
        if (state.busy) return;
        rememberQueueActivation(event.detail);
        void control.refresh();
      }}
    >
      <RefreshCw className={state.busy ? 'motion-safe:animate-spin' : ''} aria-hidden="true" />
      {state.busy ? m.realm_review_working() : m.realm_review_refresh()}
    </Button>
  );
  const returnToQueue = (
    <Button
      variant="outline"
      className={claimAction}
      disabled={state.busy}
      onClick={(event) => {
        rememberQueueActivation(event.detail);
        control.reviewCurrent();
      }}
    >
      {m.realm_review_review_current()}
    </Button>
  );
  return (
    <article
      className="mx-auto w-full max-w-4xl min-w-0 space-y-5 pb-10 text-foreground [overflow-wrap:anywhere] [&_summary]:min-h-11 [&_summary]:min-w-11"
      aria-busy={state.busy}
      aria-labelledby={`${id}-heading`}
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          {context && context.name.trim() ? (
            <ClaimReturn realmId={realmId}>
              <bdi className="line-clamp-2 text-base text-foreground">{context.name}</bdi>
            </ClaimReturn>
          ) : (
            <ClaimReturn />
          )}
          {page || receipt ? (
            <a
              href={localizeHref(staffHref({ view: 'claims' }))}
              className="ui-control inline-flex items-center text-sm underline underline-offset-4"
            >
              {m.staff_tools_title()}
            </a>
          ) : null}
        </div>
        <PageHeading id={`${id}-heading`}>{m.realm_review_heading()}</PageHeading>
        {page && showQueue && !context?.name.trim() && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {m.realm_review_realm()} <ResourceIdentifier value={realmId} />
          </div>
        )}
      </header>
      <section aria-labelledby={`${id}-queue`} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-2">
          <h2
            ref={queueBoundary}
            id={`${id}-queue`}
            tabIndex={-1}
            className={
              showQueue && page
                ? 'scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
                : 'sr-only focus:not-sr-only'
            }
          >
            {m.realm_review_queue()}
          </h2>
          {state.outcome === 'uncertain' && denied ? (
            <Button
              className={claimAction}
              variant="outline"
              disabled={!active || state.busy}
              onClick={() => void control.inspectOriginal()}
            >
              {m.realm_review_inspect_original()}
            </Button>
          ) : confirming || receipt || state.outcome === 'uncertain' || state.outcome === 'sending' ? null : (
            <>
              {canRestart && !state.busy ? (
                <div className="flex flex-wrap gap-3">
                  {state.read.kind === 'unavailable' ? (
                    <Button
                      ref={retryPageButton}
                      variant="outline"
                      className={claimAction}
                      disabled={!active}
                      onClick={(event) => {
                        if (state.busy) return;
                        rememberQueueActivation(event.detail);
                        void control.retryPage();
                      }}
                    >
                      {m.realm_review_retry_page()}
                    </Button>
                  ) : null}
                  <Button
                    ref={refreshButton}
                    variant="outline"
                    className={claimAction}
                    disabled={!active}
                    onClick={(event) => {
                      if (state.busy) return;
                      rememberQueueActivation(event.detail);
                      void control.restart();
                    }}
                  >
                    {m.realm_review_restart()}
                  </Button>
                </div>
              ) : (
                refreshQueue
              )}
            </>
          )}
        </div>
        <div aria-live="polite" aria-atomic="true">
          {showFailure ? (
            <div
              ref={state.outcome === 'conflict' ? undefined : setRecoveryBoundary}
              tabIndex={-1}
              className="space-y-3 text-sm leading-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <p>
                {state.busy
                  ? m.realm_review_working()
                  : state.read.kind === 'signed-out'
                    ? m.realm_review_signed_out()
                    : state.read.kind === 'closed'
                      ? m.realm_review_closed()
                      : denied
                        ? m.realm_review_denied()
                        : state.read.kind === 'invalid-cursor'
                          ? m.rw_claims_invalid_page()
                          : state.read.kind === 'stale-cursor'
                            ? m.rw_claims_stale_page()
                            : m.realm_review_unavailable()}
              </p>
            </div>
          ) : null}
        </div>
        {confirming ||
        state.outcome === 'conflict' ||
        (state.outcome === 'uncertain' && !denied) ||
        (state.outcome === 'sending' && !!state.intent) ? (
          <section aria-label={m.realm_review_eyebrow()} className="space-y-5">
            {confirming ? (
              <section
                ref={confirmationBoundary}
                aria-labelledby={`${id}-confirm`}
                tabIndex={-1}
                className="min-w-0 scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <ManagementReview title={m.realm_review_confirm_heading()} aria-labelledby={`${id}-confirm`}>
                  <div className="space-y-2">
                    <ContentItemHeading level={3} id={`${id}-confirm`} className="text-lg font-semibold">
                      {m.realm_review_confirm_heading()}
                    </ContentItemHeading>
                    {context?.name && (
                      <p className="text-lg font-semibold">
                        <bdi className="line-clamp-2">{context.name}</bdi>
                      </p>
                    )}
                    <ClaimantIdentity request={confirming.source} />
                    <p className="text-sm leading-6">{m.realm_review_confirm_help()}</p>
                  </div>
                  <ClaimReferences realmId={confirming.realmId} requestId={confirming.requestId} />
                  <RequestDetails request={confirming.source} hideIdentity />
                  <div
                    className="flex scroll-my-28 flex-wrap gap-3"
                    onFocus={(event) => {
                      // The phone navigation can cover controls the browser considers visible.
                      if (event.target.matches(':focus-visible'))
                        event.currentTarget.scrollIntoView?.({ block: 'nearest' });
                    }}
                  >
                    <Button
                      className={claimAction}
                      disabled={!active || state.busy}
                      onClick={(event) => {
                        pendingFocus.current =
                          event.detail === 0
                            ? {
                                kind: 'approval',
                                ticket: lifetime.ticket(),
                                request: confirming.source,
                                action: 'confirm',
                              }
                            : null;
                        void control.confirm();
                      }}
                    >
                      {m.realm_review_confirm()}
                    </Button>
                    <Button
                      variant="outline"
                      className={claimAction}
                      disabled={state.busy}
                      onClick={() => {
                        pendingFocus.current = {
                          kind: 'cancel',
                          ticket: lifetime.ticket(),
                          request: confirming.source,
                          read: state.read,
                        };
                        control.cancel();
                      }}
                    >
                      {m.realm_review_cancel()}
                    </Button>
                    <ReferenceDetails
                      realmId={confirming.source.realmId}
                      requestId={confirming.source.requestId}
                      claimant={confirming.source}
                    />
                  </div>
                </ManagementReview>
              </section>
            ) : null}
            {state.outcome === 'sending' ? (
              <p role="status" className="text-sm leading-6">
                {m.realm_review_working()}
              </p>
            ) : null}
            {state.outcome === 'conflict' ? (
              <p
                ref={setRecoveryBoundary}
                tabIndex={-1}
                role="alert"
                className="text-sm leading-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {m.realm_review_conflict()}
              </p>
            ) : null}
            {state.outcome === 'uncertain' && !denied ? (
              <div ref={setRecoveryBoundary} role="alert" className="space-y-3 text-sm leading-6">
                <p>{m.realm_review_uncertain()}</p>
                {state.busy && <p role="status">{m.realm_review_working()}</p>}
                {state.busy ? <p role="status">{m.realm_review_working()}</p> : null}
                {!state.recoveryReady && !state.busy && (
                  <Button
                    ref={inspectionButton}
                    variant="outline"
                    className={claimAction}
                    disabled={!active || state.busy}
                    onClick={(event) => {
                      pendingFocus.current =
                        event.detail === 0 && state.intent
                          ? {
                              kind: 'approval',
                              ticket: lifetime.ticket(),
                              request: state.intent.source,
                              action: 'inspect',
                            }
                          : null;
                      void control.inspectOriginal();
                    }}
                  >
                    {m.realm_review_inspect_original()}
                  </Button>
                )}
                {state.inspection && state.intent ? (
                  <section aria-label={m.realm_review_inspect_original()} className="space-y-3 border-t pt-3">
                    <p role="status">
                      {state.inspection.state === 'approved'
                        ? m.realm_review_inspected_approved()
                        : m.realm_review_inspected_pending()}
                    </p>
                    <RequestDetails request={state.intent.source} />
                    {state.inspection.state === 'approved' ? (
                      <dl>
                        <ManagementField label={m.realm_claim_status_approved_at()}>
                          <RealmClaimDate className="select-text" value={state.inspection.approvedAt} />
                        </ManagementField>
                      </dl>
                    ) : null}
                    <ReferenceDetails
                      realmId={state.intent.realmId}
                      requestId={state.intent.requestId}
                      claimant={state.intent.source}
                    />
                  </section>
                ) : state.recoveryReady ? (
                  <p role="status">{m.realm_review_inspected_missing()}</p>
                ) : null}
                {state.recoveryReady ? (
                  <Button
                    ref={approvalRetryButton}
                    variant="outline"
                    className={claimAction}
                    disabled={!active || state.busy}
                    onClick={(event) => {
                      pendingFocus.current =
                        event.detail === 0 && state.intent
                          ? {
                              kind: 'approval',
                              ticket: lifetime.ticket(),
                              request: state.intent.source,
                              action: 'retry',
                            }
                          : null;
                      void control.retry();
                    }}
                  >
                    {m.realm_review_retry()}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}
        {receipt ? (
          <section aria-label={m.realm_review_success()} className="space-y-4">
            <ContentItemFrame
              as="article"
              aria-labelledby={`${id}-receipt`}
              className="min-w-0 space-y-5 text-sm leading-6 before:inset-0"
            >
              <div
                ref={receiptBoundary}
                role="status"
                aria-labelledby={`${id}-receipt`}
                aria-describedby={`${id}-approved-claim`}
                tabIndex={-1}
                className="scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <ContentItemHeading level={3} id={`${id}-receipt`} className="flex items-center gap-2 font-semibold">
                  <Check className="size-4" aria-hidden="true" />
                  {m.realm_review_success()}
                </ContentItemHeading>
              </div>
              <div id={`${id}-approved-claim`} className="flex min-w-0 flex-wrap items-center gap-x-8 gap-y-3">
                <div className="min-w-0">
                  {state.intent ? (
                    <p className="text-base font-semibold">
                      <ClaimantIdentity request={state.intent.source} />
                    </p>
                  ) : null}
                  {!state.intent?.source.claimant?.href && (
                    <ResourceIdentifier label={m.rw_claims_claimant()} value={receipt.claimantAccountId} />
                  )}
                </div>
                <ClaimReferences realmId={receipt.realmId} requestId={receipt.requestId} />
              </div>
              {page ? (
                returnToQueue
              ) : (
                <div className="space-y-2">
                  <p role="status" className="max-w-prose">
                    {state.busy ? m.realm_review_refreshing_queue() : m.realm_review_refresh_after_approval()}
                  </p>
                  {refreshQueue}
                </div>
              )}
              {state.intent ? <ClaimHistory {...state.intent.source} approvedAt={receipt.approvedAt} /> : null}
              <ReferenceDetails
                realmId={receipt.realmId}
                requestId={receipt.requestId}
                claimant={state.intent?.source}
              />
            </ContentItemFrame>
          </section>
        ) : null}
        {page && state.outcome === 'refused' ? <div className="flex flex-wrap gap-2">{returnToQueue}</div> : null}
        {showQueue && page ? (
          <>
            {page.claimRequests.length ? (
              <ul role="list" aria-labelledby={`${id}-queue`} className="min-w-0">
                {page.claimRequests.map((request) => (
                  <li
                    key={request.requestId}
                    className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-b py-3 last:border-b-0 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,1.4fr)_auto]"
                  >
                    <h3 className="min-w-0 font-semibold">
                      <ClaimantIdentity request={request} id={`${id}-${request.requestId}`} />
                    </h3>
                    <div className="col-span-2 row-start-2 min-w-0 text-sm lg:col-span-1 lg:row-auto">
                      <RequestDetails
                        peers={page.claimRequests.map((item) => item.claimantAccountId)}
                        ambiguous={page.claimRequests.some(
                          (other) =>
                            other.claimantAccountId !== request.claimantAccountId &&
                            other.claimant?.href === request.claimant?.href,
                        )}
                        request={request}
                        rowDetailsId={`${id}-details-${request.requestId}`}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1 max-[380px]:flex-col max-w-[50vw] lg:max-w-xs">
                      <ReferenceDetails
                        realmId={request.realmId}
                        requestId={request.requestId}
                        showDates
                        claimant={request}
                      />
                      <Button
                        variant="outline"
                        className={claimAction}
                        disabled={!active || !available || !request.approvalAdvice || !request.claimant}
                        aria-disabled={state.busy || !editable || !request.approvalAdvice || !request.claimant}
                        aria-describedby={`${id}-${request.requestId} ${id}-details-${request.requestId}`}
                        ref={
                          pendingFocus.current?.kind === 'cancel' && sameRequest(pendingFocus.current.request, request)
                            ? selectedReviewButton
                            : undefined
                        }
                        onClick={(event) => {
                          if (!editable) return;
                          pendingFocus.current =
                            event.detail === 0 ? { kind: 'review', ticket: lifetime.ticket(), request } : null;
                          void control.prepare(request.requestId);
                        }}
                      >
                        {m.realm_review_review()}
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-2 p-2 leading-7">
                {pending || state.busy ? (
                  <p role="status">{m.realm_review_working()}</p>
                ) : cycle ? (
                  <p role="alert">{m.realm_review_unavailable()}</p>
                ) : (
                  <>
                    <p className="font-medium">{page.next ? m.realm_review_sparse() : m.realm_review_empty()}</p>
                    <p className="text-sm text-muted-foreground">
                      {page.next ? m.realm_review_sparse_help() : m.realm_review_empty_help()}
                    </p>
                  </>
                )}
              </div>
            )}
            {available && !pending ? (
              <VisitedPageNavigation
                section={m.realm_review_queue()}
                current={state.cursor}
                offered={cycle ? null : page.next}
                busy={!editable}
                onSelect={(target, _move, _trigger, keyboard) => {
                  rememberQueueActivation(keyboard ? 0 : 1);
                  if (target) void control.next();
                  else void control.restart();
                }}
              />
            ) : null}
          </>
        ) : null}
      </section>
      {page && !receipt ? (
        <details className="min-w-0 border-t text-sm leading-6 text-muted-foreground">
          <NativeDisclosureSummary className="w-fit cursor-pointer content-center font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            {m.realm_review_guidance_heading()}
          </NativeDisclosureSummary>
          <div className="max-w-prose space-y-3 py-2">
            {context?.name ? (
              <p dir="auto" className="font-medium">
                {context.name}
              </p>
            ) : null}
            {context?.description ? <p dir="auto">{context.description}</p> : null}
            <p>{m.realm_review_guidance_dates()}</p>
            <p>{m.realm_review_guidance_authority()}</p>
            <p>{m.realm_review_guidance_privacy()}</p>
            <p>
              {m.realm_review_realm()}{' '}
              <Reference full label={m.realm_resource_label()}>
                {realmId}
              </Reference>
            </p>
          </div>
        </details>
      ) : null}
    </article>
  );
}

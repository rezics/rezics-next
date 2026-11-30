import { RealmClaimDate } from './realm-claim-date';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, CircleHelp, Inbox, RefreshCw } from 'lucide-react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Badge } from '@rezics/ui/shadcn/badge';
import { PageHeading } from '../shell/page-heading';
import { m } from '../paraglide/messages.js';
import {
  ManagementField,
  ManagementReference as Reference,
  ManagementReferences,
  ManagementReview,
} from './members/management-ui';
import { localizeHref } from '../paraglide/runtime.js';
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

function ReferenceDetails({
  realmId,
  requestId,
  request,
}: {
  realmId: string;
  requestId?: string;
  request?: RealmClaimReviewRequest;
}) {
  return (
    <ManagementReferences label={requestId ? m.community_management_details_claim_summary() : m.realm_review_realm()}>
      <ManagementField label={m.realm_review_realm()}>
        <Reference>{realmId}</Reference>
      </ManagementField>
      {requestId ? (
        <ManagementField label={m.realm_claim_reference()}>
          <Reference>{requestId}</Reference>
        </ManagementField>
      ) : null}
      {request && (
        <>
          <ManagementField label={m.realm_review_claimant()}>
            <Reference>{request.claimantAccountId}</Reference>
          </ManagementField>
          <ManagementField label={m.realm_claim_orphaned_at()}>
            <RealmClaimDate value={request.orphanedAt} />
          </ManagementField>
          <ManagementField label={m.realm_claim_eligible_at()}>
            <RealmClaimDate value={request.claimEligibleAt} />
          </ManagementField>
        </>
      )}
    </ManagementReferences>
  );
}
function ClaimantName({ request }: { request: RealmClaimReviewRequest }) {
  const label =
    request.claimant?.label.trim() && request.claimant.label !== 'Claimant'
      ? request.claimant.label
      : m.realm_review_details_request_heading();
  return request.claimant?.href ? (
    <a
      href={request.claimant.href}
      className="inline-block max-w-full content-center underline decoration-border underline-offset-4 hover:decoration-current"
    >
      <bdi>{label}</bdi>
    </a>
  ) : (
    <bdi>{label}</bdi>
  );
}
function RequestDetails({ request }: { request: RealmClaimReviewRequest }) {
  return (
    <div className="w-full min-w-0 space-y-3">
      <p className="text-lg font-semibold">
        <ClaimantName request={request} />
      </p>
      <dl className="grid w-full min-w-0 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
        <ManagementField label={m.realm_review_claimant()} className="sm:col-span-2 xl:col-span-3">
          <Reference>{request.claimantAccountId}</Reference>
        </ManagementField>
        <ManagementField label={m.realm_claim_orphaned_at()}>
          <RealmClaimDate value={request.orphanedAt} />
        </ManagementField>
        <ManagementField label={m.realm_claim_eligible_at()}>
          <RealmClaimDate value={request.claimEligibleAt} />
        </ManagementField>
        <ManagementField label={m.realm_claim_requested_at()}>
          <RealmClaimDate value={request.requestedAt} />
        </ManagementField>
      </dl>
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
  useEffect(() => {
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
  }, []);
  useRealmClaimDeparture(lifetime, control, ready);
  useEffect(() => {
    pendingFocus.current = null;
    control.reconnect();
    if (load || (lifetime && connectionRevision > 0)) {
      const ticket = lifetime?.ticket();
      queueMicrotask(() => {
        if (lifetime && ticket !== undefined && !lifetime.owns(ticket)) return;
        void control.refresh();
      });
    }
    return () => {
      pendingFocus.current = null;
      control.disconnect();
    };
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
  const state = active ? snapshot : hidden;
  useLayoutEffect(() => {
    const intent = pendingFocus.current;
    if (!intent) return;
    if (!active || !lifetime.owns(intent.ticket)) {
      pendingFocus.current = null;
      return;
    }
    if (state.busy) return;
    if (intent.kind === 'queue') {
      pendingFocus.current = null;
      if (state.read.kind === 'ready') queueBoundary.current?.focus();
      else (retryPageButton.current ?? refreshButton.current)?.focus();
      return;
    }
    if (intent.kind === 'review') {
      if (state.outcome === 'confirming' && state.intent && sameRequest(state.intent.source, intent.request)) {
        pendingFocus.current = null;
        confirmationBoundary.current?.focus();
      } else pendingFocus.current = null;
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
    if (state.outcome === 'approved' && receiptBoundary.current) receiptBoundary.current.focus();
    else if (state.outcome === 'uncertain')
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
  }, [active, lifetime, state]);
  function rememberQueueActivation(detail: number) {
    pendingFocus.current = detail === 0 ? { kind: 'queue', ticket: lifetime.ticket() } : null;
  }
  const page = state.read.kind === 'ready' ? state.read.page : null;
  const confirming = page && state.outcome === 'confirming' ? state.intent : null;
  const denied = state.read.kind === 'denied' || state.read.kind === 'signed-out' || state.read.kind === 'closed';
  const canRestart = ['unavailable', 'invalid-cursor', 'stale-cursor'].includes(state.read.kind);
  const receipt = !denied && state.outcome === 'approved' ? state.receipt : null;
  const editable = active && !state.busy && state.outcome === 'idle';
  const approvalActive =
    !!state.intent &&
    (state.outcome === 'confirming' ||
      state.outcome === 'sending' ||
      state.outcome === 'uncertain' ||
      state.outcome === 'conflict');
  const confirmation = confirming ? (
    <section
      ref={confirmationBoundary}
      aria-labelledby={`${id}-confirm`}
      tabIndex={-1}
      className="min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ManagementReview title={m.realm_review_confirm_heading()} aria-labelledby={`${id}-confirm`}>
        <div className="space-y-2">
          <ContentItemHeading level={3} id={`${id}-confirm`} className="text-lg font-semibold">
            {m.realm_review_confirm_heading()}
          </ContentItemHeading>
          <p className="text-sm leading-6">{m.realm_review_confirm_help()}</p>
        </div>
        <RequestDetails request={confirming.source} />
        <ReferenceDetails realmId={confirming.source.realmId} requestId={confirming.source.requestId} />
        <div className="flex flex-wrap gap-3">
          <Button
            size="lg"
            className="h-auto min-h-10 max-w-full py-2 whitespace-normal text-start pointer-coarse:min-h-11"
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
            size="lg"
            variant="outline"
            className="max-w-full whitespace-normal text-start"
            disabled={state.busy}
            onClick={(event) => {
              pendingFocus.current =
                event.detail === 0
                  ? { kind: 'cancel', ticket: lifetime.ticket(), request: confirming.source, read: state.read }
                  : null;
              control.cancel();
            }}
          >
            {m.realm_review_cancel()}
          </Button>
        </div>
      </ManagementReview>
    </section>
  ) : null;
  return (
    <article
      className="mx-auto w-full max-w-4xl min-w-0 space-y-6 py-1 text-foreground [overflow-wrap:anywhere] sm:py-3"
      aria-busy={state.busy}
    >
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b pb-5">
        <div className="min-w-0 flex-1 basis-64 space-y-2">
          {page?.realmPresentation?.state === 'available' && (
            <a
              className="inline-flex max-w-full items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              href={localizeHref(`/realms/${realmId}`)}
            >
              <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden />
              <bdi>{page.realmPresentation.name}</bdi>
            </a>
          )}
          <PageHeading>{m.realm_review_heading()}</PageHeading>
          <p className="max-w-prose text-sm leading-6 text-muted-foreground">{m.realm_review_intro()}</p>
        </div>
        {canRestart && !state.busy && state.outcome !== 'uncertain' ? (
          <div className="flex flex-wrap gap-3">
            {state.read.kind === 'unavailable' ? (
              <Button
                ref={retryPageButton}
                variant="outline"
                className="max-w-full whitespace-normal text-start"
                disabled={!active}
                onClick={(event) => {
                  rememberQueueActivation(event.detail);
                  void control.retryPage();
                }}
              >
                {m.realm_review_retry_page()}
              </Button>
            ) : null}
            <Button
              variant="outline"
              className="max-w-full whitespace-normal text-start"
              disabled={!active}
              onClick={(event) => {
                rememberQueueActivation(event.detail);
                void control.restart();
              }}
            >
              {m.realm_review_restart()}
            </Button>
          </div>
        ) : (
          <Button
            ref={refreshButton}
            variant="outline"
            className="max-w-full whitespace-normal text-start"
            disabled={!active || state.busy || state.outcome === 'uncertain'}
            onClick={(event) => {
              rememberQueueActivation(event.detail);
              void control.refresh();
            }}
          >
            <RefreshCw className={state.busy ? 'animate-spin' : ''} aria-hidden="true" />
            {state.busy ? m.realm_review_working() : m.realm_review_refresh()}
          </Button>
        )}
      </header>
      <div className="min-w-0 space-y-6">
        <section aria-labelledby={`${id}-queue`} className="min-w-0 overflow-clip rounded-xl border">
          <div className="border-b bg-muted/40 px-4 py-3 sm:px-5">
            <h2
              ref={queueBoundary}
              id={`${id}-queue`}
              tabIndex={-1}
              className="flex items-center gap-2 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Inbox className="size-4 text-muted-foreground" aria-hidden />
              {m.realm_review_queue()}
            </h2>
          </div>
          <div aria-live="polite" aria-atomic="true" className="space-y-4">
            {!page && !receipt && !approvalActive ? (
              <div
                ref={state.outcome === 'conflict' ? undefined : setRecoveryBoundary}
                tabIndex={-1}
                className="space-y-3 rounded-xl border bg-muted/20 p-4 text-sm leading-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                          : m.realm_review_unavailable()}
                </p>
                {!state.busy && state.outcome === 'approved' ? <p>{m.realm_review_refresh_after_approval()}</p> : null}
              </div>
            ) : null}
          </div>
          {page ? (
            <>
              {page.claimRequests.length ? (
                <ul aria-labelledby={`${id}-queue`} className="min-w-0 divide-y">
                  {page.claimRequests.map((request) => (
                    <li key={request.requestId} className="min-w-0 space-y-3 p-4 sm:p-6">
                      <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2">
                        <div className="min-w-0 flex-1 basis-48 space-y-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                            <h3 className="min-w-0 text-lg font-semibold tracking-tight">
                              <ClaimantName request={request} />
                            </h3>
                            <Badge variant="secondary">{m.realm_review_pending()}</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {m.realm_claim_requested_at()} <RealmClaimDate value={request.requestedAt} />
                          </p>
                        </div>
                        <Button
                          variant="default"
                          size="lg"
                          className={
                            confirming?.requestId === request.requestId
                              ? 'hidden'
                              : 'h-auto min-h-10 max-w-full py-2 whitespace-normal text-start pointer-coarse:min-h-11'
                          }
                          disabled={!editable || !request.approvalAdvice}
                          ref={
                            pendingFocus.current?.kind === 'cancel' &&
                            sameRequest(pendingFocus.current.request, request)
                              ? selectedReviewButton
                              : undefined
                          }
                          onClick={(event) => {
                            pendingFocus.current =
                              event.detail === 0 ? { kind: 'review', ticket: lifetime.ticket(), request } : null;
                            void control.prepare(request.requestId);
                          }}
                        >
                          {m.realm_review_review()}
                          <ArrowRight aria-hidden="true" />
                        </Button>
                      </div>
                      {confirming?.requestId === request.requestId ? (
                        confirmation
                      ) : (
                        <ReferenceDetails realmId={request.realmId} requestId={request.requestId} request={request} />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="space-y-2 p-5 leading-7">
                  <p className="font-medium">{page.next ? m.realm_review_sparse() : m.realm_review_empty()}</p>
                  <p className="text-sm text-muted-foreground">
                    {page.next ? m.realm_review_sparse_help() : m.realm_review_empty_help()}
                  </p>
                </div>
              )}
              {page.next && state.outcome === 'idle' ? (
                <Button
                  variant="outline"
                  className="m-3 max-w-full whitespace-normal text-start"
                  disabled={!editable}
                  onClick={(event) => {
                    rememberQueueActivation(event.detail);
                    void control.next();
                  }}
                >
                  {m.realm_review_next()}
                  <ArrowRight aria-hidden="true" />
                </Button>
              ) : null}
            </>
          ) : null}
        </section>
        <div className="grid min-w-0 gap-4 text-sm leading-6 sm:grid-cols-2">
          {page && (
            <details className="group/community border-t">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 font-medium focus-visible:outline-2 focus-visible:outline-ring">
                {m.thread_reading_about()}
                <ChevronDown aria-hidden className="size-4 group-open/community:rotate-180" />
              </summary>
              <div className="space-y-2 pb-3 text-muted-foreground">
                {page.realmPresentation?.state === 'available' && <p>{page.realmPresentation.description}</p>}
                <dl>
                  <ManagementField label={m.realm_review_realm()}>
                    <Reference>{realmId}</Reference>
                  </ManagementField>
                </dl>
              </div>
            </details>
          )}
          <details className="group/help border-t">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 font-medium focus-visible:outline-2 focus-visible:outline-ring marker:content-none">
              <CircleHelp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {m.realm_review_guidance_heading()}
              <ChevronDown aria-hidden className="size-4 group-open/help:rotate-180" />
            </summary>
            <div className="max-w-prose space-y-2 pb-4 text-muted-foreground">
              <p>{m.realm_review_guidance_dates()}</p>
              <p>{m.realm_review_guidance_authority()}</p>
              <p>{m.realm_review_guidance_privacy()}</p>
            </div>
          </details>
        </div>
      </div>
      {confirming && !page?.claimRequests.some((row) => row.requestId === confirming.requestId) && confirmation}
      {state.outcome === 'conflict' ||
      (state.outcome === 'uncertain' && !denied) ||
      (state.outcome === 'sending' && !!state.intent) ? (
        <section aria-label={m.realm_review_eyebrow()} className="space-y-5 border-t pt-6">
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
              className="rounded-xl border p-4 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {m.realm_review_conflict()}
            </p>
          ) : null}
          {state.outcome === 'uncertain' && !denied ? (
            <div ref={setRecoveryBoundary} role="alert" className="space-y-3 rounded-xl border p-4 text-sm leading-6">
              <p>{m.realm_review_uncertain()}</p>
              {state.busy ? <p role="status">{m.realm_review_working()}</p> : null}
              <Button
                ref={inspectionButton}
                variant="outline"
                className="max-w-full whitespace-normal text-start"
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
              {state.inspection && state.intent ? (
                <section aria-label={m.realm_review_inspect_original()} className="space-y-3 border-t pt-3">
                  <p role="status">
                    {state.inspection.state === 'approved'
                      ? m.realm_review_inspected_approved()
                      : m.realm_review_inspected_pending()}
                  </p>
                  <RequestDetails request={state.intent.source} />
                  {state.inspection.state === 'approved' ? (
                    <ManagementField label={m.realm_claim_status_approved_at()}>
                      <RealmClaimDate value={state.inspection.approvedAt} />
                    </ManagementField>
                  ) : null}
                  <ReferenceDetails realmId={state.intent.realmId} requestId={state.intent.requestId} />
                </section>
              ) : state.recoveryReady ? (
                <p role="status">{m.realm_review_inspected_missing()}</p>
              ) : null}
              {state.recoveryReady ? (
                <Button
                  ref={approvalRetryButton}
                  variant="outline"
                  className="max-w-full whitespace-normal text-start"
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
        <section aria-label={m.realm_review_success()} className="space-y-4 border-t pt-6">
          <ContentItemFrame
            as="article"
            role="status"
            aria-labelledby={`${id}-receipt`}
            className="space-y-3 p-5 text-sm leading-6"
          >
            <div
              ref={receiptBoundary}
              tabIndex={-1}
              className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <ContentItemHeading level={3} id={`${id}-receipt`} className="flex items-center gap-2 font-semibold">
                <Check className="size-4" aria-hidden="true" />
                {m.realm_review_success()}
              </ContentItemHeading>
            </div>
            <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-muted-foreground">{m.realm_review_claimant()}</dt>
                <dd>
                  {state.intent ? <ClaimantName request={state.intent.source} /> : null}
                  <Reference>{receipt.claimantAccountId}</Reference>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">{m.realm_claim_orphaned_at()}</dt>
                <dd>
                  <RealmClaimDate value={receipt.orphanedAt} />
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">{m.realm_claim_status_approved_at()}</dt>
                <dd>
                  <RealmClaimDate value={receipt.approvedAt} />
                </dd>
              </div>
            </dl>
            <p>{m.realm_review_success_help()}</p>
            <ReferenceDetails realmId={receipt.realmId} requestId={receipt.requestId} />
          </ContentItemFrame>
          {state.intent ? (
            <section aria-labelledby={`${id}-original-request`} className="space-y-3 rounded-xl border bg-muted/20 p-4">
              <ContentItemHeading level={3} id={`${id}-original-request`} className="text-base font-semibold">
                {m.realm_claim_request()}
              </ContentItemHeading>
              <dl className="grid min-w-0 gap-4 text-sm sm:grid-cols-2">
                <ManagementField label={m.realm_claim_eligible_at()}>
                  <RealmClaimDate value={state.intent.source.claimEligibleAt} />
                </ManagementField>
                <ManagementField label={m.realm_claim_requested_at()}>
                  <RealmClaimDate value={state.intent.source.requestedAt} />
                </ManagementField>
              </dl>
            </section>
          ) : null}
          {!page ? (
            <div
              ref={state.outcome === 'conflict' ? undefined : setRecoveryBoundary}
              tabIndex={-1}
              role="status"
              className="space-y-3 rounded-xl border bg-muted/20 p-4 text-sm leading-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                        : m.realm_review_unavailable()}
              </p>
              {!state.busy ? <p>{m.realm_review_refresh_after_approval()}</p> : null}
            </div>
          ) : null}
        </section>
      ) : null}
      {page && ['approved', 'conflict', 'refused'].includes(state.outcome) ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="max-w-full whitespace-normal text-start"
            disabled={state.busy}
            onClick={() => {
              pendingFocus.current = null;
              control.reviewCurrent();
            }}
          >
            {m.realm_review_review_current()}
          </Button>
        </div>
      ) : null}
    </article>
  );
}

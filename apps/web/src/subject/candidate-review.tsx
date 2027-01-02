import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readSparseWindows } from '../search/read-sparse-windows';
import { seenCursor, type CursorHistory } from '../search/visited-pages';
import { CandidateSourceIdentity, candidateProviderName } from './candidate-source-identity';
import { ArtworkProposal, ArtworkStatementPreview, artworkStatementLabel, cropCaptionIncludes } from './artwork-editor';
import { useCatalogueOutcomeFocus } from '../features/catalogue/catalogue-return-focus';
import { isPostPlacement } from '@rezics/definitions/about-post';
import { MAX_SLOT_SELECTION } from '@rezics/definitions/contract';
import { introductionChoices } from './introduction-choices';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { WikiCitation } from '../features/catalogue/wiki-citation';
import { StatementReferenceGroups } from '../features/catalogue/statement-reference-groups';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { useCallback, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { Link } from '@tanstack/react-router';
import { useCandidateWork, type CandidateWork } from './candidate-lifetime';
import { ComparisonValue } from '../features/catalogue/comparison-value';
import { ContextComparisonView } from '../features/catalogue/context-curation-view';
import { Button } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import {
  isWatchDestination,
  statementEvidence,
  watchDestinations,
  watchEvidence,
  type WatchDestinations,
} from '../features/catalogue/watch-evidence';
import { CandidateValue } from '../features/pages/scalar-value';
import { pageText, webUrl, type LinkProps, type Snak } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref } from '../session/return-target';
import { subjectHref } from './subject-href';
import { candidateCanSelect, editCandidateDraft, refreshCandidateDraft, type CandidateDraft } from './candidate-draft';
import {
  candidateContext,
  candidateSourceRecords,
  nativeOperationAvailability,
  publicCandidateSelection,
  sameCandidateSelection,
  candidateIsPublic,
  publicSlotStatements,
  type Candidate,
  type CandidateCommand,
  type CandidateFailure,
  type CandidateRead,
  type CandidateResult,
  type CandidateSlot,
  type CandidateTransport,
} from './candidates';
import { ContributionLifecycle, type ContributionActivity } from '../features/catalogue/contribution-lifecycle-view';
import type {
  ContributionAddress,
  ContributionAvailability,
  ContributionCommand,
  ContributionResult,
} from '../features/catalogue/contribution-lifecycle';
import { isRejectedEditionDate } from './correction-resubmission';

/** Session BFF for own-contribution delete/restore. Native author evidence remains authoritative. */
type CandidateLifecycle = {
  change: (command: ContributionCommand, work: CandidateWork) => Promise<ContributionResult>;
  read: (address: ContributionAddress, work: CandidateWork) => Promise<ContributionAvailability>;
};

type CandidateRepair = (
  candidate: Candidate,
  work: CandidateWork,
  session: string | undefined,
  trigger: HTMLButtonElement,
) => void;

/** Keep the public entry independent of the private candidate reader and its work lease. */
export function CandidateReviewPanel({
  locale,
  intro = true,
  region,
  focusable,
  returnHref,
  returnLabel,
  canReturn,
  status,
  children,
}: {
  locale: string;
  intro?: boolean;
  region?: Ref<HTMLElement>;
  focusable?: boolean;
  returnHref?: string | undefined;
  returnLabel?: string | undefined;
  canReturn?: () => boolean;
  status?: ReactNode;
  children: ReactNode;
}) {
  const options = { locale: locale as never };
  return (
    <section
      id="candidate-review"
      ref={region}
      tabIndex={focusable ? -1 : undefined}
      aria-label={m.candidate_title({}, options)}
      className="min-w-0 scroll-mt-24 space-y-4 [overflow-wrap:anywhere] [&_button]:text-start [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:[overflow-wrap:anywhere] max-md:[&_a]:inline-flex max-md:[&_a]:items-center pointer-coarse:[&_a]:inline-flex pointer-coarse:[&_a]:items-center [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-offset-2 [&_a]:focus-visible:outline-ring"
    >
      <div className="space-y-1">
        <ContentItemHeading
          level={2}
          tabIndex={-1}
          className="w-fit scroll-mt-16 text-xl font-semibold md:scroll-mt-20"
        >
          {m.candidate_title({}, options)}
        </ContentItemHeading>
        {intro && <p className="text-sm text-muted-foreground">{m.candidate_intro({}, options)}</p>}
        {returnHref && (
          <Link
            className="inline-flex ui-touch-target items-center text-sm font-medium text-primary underline underline-offset-4"
            to={returnHref as never}
            onClick={(event) => {
              if (canReturn && !canReturn()) event.preventDefault();
            }}
          >
            {returnLabel ?? m.changes_return_to_changes()}
          </Link>
        )}
        {status}
      </div>
      {children}
    </section>
  );
}

export function CandidateReviewEntry({
  locale,
  entryRef,
  ...intent
}: {
  locale: string;
  entryRef?: Ref<HTMLButtonElement> | undefined;
} & ({ onOpen: () => void } | { signInTo: string })) {
  return (
    <Button
      className="ui-control scroll-mt-28"
      ref={entryRef}
      data-review-entry
      variant="outline"
      {...('signInTo' in intent
        ? { nativeButton: false, render: <a role="link" href={websiteSignInHref(intent.signInTo)} /> }
        : { type: 'button' as const, onClick: intent.onOpen })}
    >
      {m.candidate_entry({}, { locale: locale as never })}
    </Button>
  );
}

/** A session-only region: the owning subject route mounts it only after sign-in hydration. */
export function CandidateReview(props: Omit<ComponentProps<typeof CandidateReviewLive>, 'work'>) {
  const { id, locale, initialProperty, exactCandidate, context, slot, returnHref, returnLabel, returnUnavailable } =
    props;
  const work = useCandidateWork(
    JSON.stringify([
      id,
      locale,
      initialProperty,
      exactCandidate,
      context,
      slot?.target,
      slot?.sameAs,
      slot?.key,
      returnHref,
      returnLabel,
      returnUnavailable,
    ]),
    props.transport.reader,
  );
  if (!work.live()) return null;
  return <CandidateReviewLive key={work.generation} {...props} work={work} />;
}

type DecisionReceipt = Extract<CandidateResult, { ok: true }>;
type FollowDecision =
  | { command: CandidateCommand; receipt: DecisionReceipt }
  | { refusal: CandidateFailure; observed?: Extract<CandidateRead, { ok: true }> };

function CandidateReviewLive({
  id,
  locale,
  transport,
  lifecycle,
  onContributionPendingChange,
  onRepair,
  entryRef,
  reviewTrigger,
  onClose,
  initialProperty,
  exactCandidate,
  context,
  slot,
  returnHref,
  returnLabel,
  returnUnavailable,
  requireActionObservation = false,
  documents,
  work,
}: {
  work: CandidateWork;
  id: string;
  locale: string;
  transport: CandidateTransport;
  lifecycle?: CandidateLifecycle;
  onContributionPendingChange?: (pending: boolean) => void;
  onRepair?: CandidateRepair | undefined;
  entryRef?: Ref<HTMLButtonElement> | undefined;
  reviewTrigger?: HTMLButtonElement;
  onClose?: () => void;
  initialProperty?: string | undefined;
  exactCandidate?: string;
  context?: string;
  returnHref?: string;
  returnLabel?: string;
  returnUnavailable?: boolean;
  /** Used by the authored visit, whose commands have distinct mounted native operations. */
  requireActionObservation?: boolean;
  slot?: CandidateSlot | undefined;
  documents?: { public: unknown; candidates: unknown };
}) {
  const options = { locale: locale as never };
  const [opened, setOpened] = useState(!!(initialProperty && exactCandidate));
  const [read, setRead] = useState<CandidateRead>();
  const [property, setProperty] = useState(initialProperty ?? '');
  const [candidate, setCandidate] = useState<Candidate>();
  // Retain only the supplied continuation while the requested proposal is absent.
  const [nextExact, setNextExact] = useState<string>();
  const exactPage = useRef<string | undefined>(undefined);
  const [comparisonId, setComparisonId] = useState<string | null>(null);
  const [lifecycleCandidate, setLifecycleCandidate] = useState(exactCandidate);
  // Queued controls check the holder immediately, even before the disabled state renders.
  const contribution = useRef<ContributionActivity>(null);
  const [activity, setActivity] = useState<'sending' | 'retry' | null>(null);
  const reportContribution = useCallback(
    (next: ContributionActivity) => {
      if (next === contribution.current) return;
      const wasPending = contribution.current !== null;
      const pending = next !== null;
      contribution.current = next;
      setActivity(typeof next === 'function' ? 'retry' : next);
      if (wasPending !== pending) onContributionPendingChange?.(pending);
    },
    [onContributionPendingChange],
  );
  const [confirmation, setConfirmation] = useState<CandidateCommand['operation'] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, CandidateDraft>>({});
  const [modes, setModes] = useState<Record<string, 'inherit' | 'replace' | 'suppress'>>({});
  const isContextReview = !!context && context !== candidateContext;
  const mode = isContextReview ? (modes[property] ?? 'replace') : 'replace';
  const [busy, setBusy] = useState(false);
  const feedback = useCatalogueOutcomeFocus(busy);
  const [failure, setFailure] = useState<CandidateFailure>();
  const [actionFailure, setActionFailure] = useState<'denied' | 'unavailable'>();
  const [receipt, setReceipt] = useState<DecisionReceipt>();
  const pendingSelection = !isContextReview && receipt?.kind === 'pending';
  const follow = useRef<FollowDecision | undefined>(undefined);
  const reading = useRef<AbortController | null>(null);
  const history = useRef<CursorHistory | undefined>(undefined);
  const addresses = useRef(new Map<string, string | undefined>());
  // StrictMode remounts the same lease. Retire suspended reads only when the review really leaves.
  useEffect(
    () => () =>
      queueMicrotask(() => {
        if (!work.live()) reading.current?.abort();
      }),
    [work],
  );
  const confirmationTitle = useId();
  const overviewId = useId();
  const comparison = useRef<HTMLDivElement>(null);
  const lastReviewButton = useRef<HTMLButtonElement>(null);
  const reviewRegion = useRef<HTMLElement>(null);
  const followEntry = useRef(false);
  useEffect(() => {
    if (!followEntry.current || busy) return;
    followEntry.current = false;
    const region = reviewRegion.current;
    if (!region || !work.live() || document.activeElement !== document.body) return;
    const target = region.querySelector<HTMLElement>(opened ? 'h2' : '[data-review-entry]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start' });
  }, [opened, busy, work]);
  const reviewFocus = useRef<'comparison' | 'list' | null>(null);
  const confirmationRegion = useRef<HTMLElement>(null);
  const confirmationTrigger = useRef<HTMLButtonElement | null>(null);
  const restoreConfirmationFocus = useRef(false);
  const request = useRef<CandidateCommand | null>(null);
  const running = useRef(false);
  const locked = busy || confirmation !== null || !!request.current;
  const currentReview = useRef({ blocked: locked, lifecycleCandidate });
  currentReview.current = { blocked: locked, lifecycleCandidate };
  const sending = activity === 'sending';
  const session = useRef<string | undefined>(undefined);
  const openedTarget = useRef<string | null>(null);
  const target =
    initialProperty && exactCandidate
      ? JSON.stringify([id, initialProperty, exactCandidate, context, slot?.target, slot?.sameAs, slot?.key])
      : null;
  const current = read?.ok ? read : undefined;
  const acceptanceAvailability = current?.actions
    ? nativeOperationAvailability(current.actions.context, 'context:accept', 'subject.accept_candidate')
    : undefined;
  const rejectionAvailability = current?.actions
    ? nativeOperationAvailability(current.actions.context, 'context:accept', 'subject.reject_candidate')
    : undefined;
  const selectionAvailability = current?.actions
    ? nativeOperationAvailability(current.actions.context, 'context:adopt', 'subject.adopt')
    : undefined;
  const subjectActionUnavailable =
    !!context && !!current && (!current.actions || current.actions.subject.state !== 'available');
  const actionObservationRequired = requireActionObservation || !!context;
  const actionReadUnavailable =
    [acceptanceAvailability, rejectionAvailability, selectionAvailability].some(
      (availability) => availability === 'unavailable',
    ) || subjectActionUnavailable;
  const actionDenied = [acceptanceAvailability, rejectionAvailability, selectionAvailability].some(
    (availability) => availability === 'denied',
  );
  const readOnlyComparison =
    !!exactCandidate &&
    !isContextReview &&
    acceptanceAvailability === 'denied' &&
    rejectionAvailability === 'denied' &&
    selectionAvailability === 'denied';
  const actionAllowed = (operation: CandidateCommand['operation']) => {
    if (!actionObservationRequired) return true;
    if (actionFailure) return false;
    const action = operation === 'adopt' ? 'context:adopt' : 'context:accept';
    const operationId =
      operation === 'adopt'
        ? 'subject.adopt'
        : operation === 'accept'
          ? 'subject.accept_candidate'
          : 'subject.reject_candidate';
    return nativeOperationAvailability(current?.actions?.context, action, operationId) === 'allowed';
  };
  const actionProjectionUnavailable =
    actionObservationRequired &&
    (actionFailure === 'unavailable' ||
      (!!current &&
        (!current.actions ||
          current.actions.context.state !== 'available' ||
          (context && current.actions.subject.state !== 'available'))));
  const publicRead = isContextReview ? current?.contextReview?.reading : current?.public;
  const watches = watchDestinations([
    ...(publicRead?.subject.statements['rezics:watchUrl'] ?? []),
    ...(property === 'rezics:watchUrl' ? (current?.page?.candidates ?? []).map((item) => item.statement) : []),
  ]);
  const draft = drafts[property];
  const maximum = current?.fields.find((field) => field.id === property)?.multivalued ? MAX_SLOT_SELECTION : 1;
  const safeReturnHref =
    returnHref && returnHref.startsWith('/') && !returnHref.startsWith('//') && !returnHref.includes('\\')
      ? returnHref
      : undefined;
  const publicStatements = isContextReview
    ? (current?.contextReview?.selected ?? []).filter(
        (statement) => statement.rank === 'normal' || statement.rank === 'preferred',
      )
    : publicRead
      ? publicSlotStatements(publicRead, property, slot)
      : [];
  const displayedStatements = watches
    ? publicStatements.map((item) => statementEvidence(item, watches))
    : publicStatements;
  // Public values outside this page remain choices. No page ever stands in for the whole selection.
  const choices = new Map(publicStatements.map((statement) => [statement.id, { statement, eligible: true }]));
  for (const item of current?.page?.candidates ?? [])
    choices.set(item.id, { statement: item.statement, eligible: candidateCanSelect(item) });
  const introductions = isPostPlacement(property) ? introductionChoices(choices) : undefined;
  const valid =
    (isContextReview && mode !== 'replace') ||
    (!!draft &&
      draft.selection.length <= maximum &&
      (!introductions || introductions.valid(draft)) &&
      draft.selection.every((entry) => choices.get(entry.candidate)?.eligible));
  const action =
    confirmation === 'reject'
      ? m.candidate_reject({}, options)
      : confirmation === 'adopt'
        ? isContextReview
          ? m.context_adopt({}, options)
          : m.candidate_adopt({}, options)
        : m.candidate_accept({}, options);

  function withdrawPrivateReview() {
    follow.current = undefined;
    addresses.current.clear();
    history.current = undefined;
    exactPage.current = undefined;
    setNextExact(undefined);
    session.current = undefined;
    request.current = null;
    setRead(undefined);
    setComparisonId(null);
    setCandidate(undefined);
    setLifecycleCandidate(undefined);
    setConfirmation(null);
    setDrafts({});
    setReceipt(undefined);
  }

  function hasExactCandidate(value: Extract<CandidateRead, { ok: true }>, field: string) {
    return (
      !exactCandidate ||
      value.page?.candidates.some(
        (item) => item.id === exactCandidate && item.retracted === null && item.statement.property.id === field,
      )
    );
  }

  function replaceReview(proceed: () => void) {
    if (!work.live() || running.current || request.current) return;
    if (lifecycle && lifecycleCandidate !== currentReview.current.lifecycleCandidate) return;
    const pending = contribution.current;
    if (!pending) {
      // Fence an already queued contribution control before the replacement render.
      currentReview.current.blocked = true;
      return proceed();
    }
    if (pending === 'sending') return;
    pending(() => {
      if (!work.live() || running.current || request.current || contribution.current !== pending) return;
      reportContribution(null);
      setLifecycleCandidate(undefined);
      proceed();
    });
  }

  function closeReview() {
    followEntry.current = true;
    onClose?.();
    follow.current = undefined;
    setOpened(false);
    setNextExact(undefined);
    exactPage.current = undefined;
    setRead(undefined);
    setComparisonId(null);
    setCandidate(undefined);
    setLifecycleCandidate(undefined);
    setReceipt(undefined);
    setFailure(undefined);
    setProperty(initialProperty ?? '');
  }

  // Even a continuation for the same field may replace the session or remove the page.
  function load(field = property, cursor = exactPage.current) {
    replaceReview(() => {
      if (field !== property) {
        setProperty(field);
        setLifecycleCandidate(exactCandidate && field === initialProperty ? exactCandidate : undefined);
      }
      void readPage(field, cursor, field === property && cursor === exactPage.current ? follow.current : undefined);
    });
  }

  async function readPage(field: string, cursor: string | undefined, after?: FollowDecision) {
    const controller = new AbortController();
    reading.current = controller;
    follow.current = after;
    running.current = true;
    setOpened(true);
    setNextExact(undefined);
    exactPage.current = undefined;
    setBusy(true);
    setFailure(undefined);
    setActionFailure(undefined);
    setConfirmation(null);
    setComparisonId(null);
    setCandidate(undefined);
    setReceipt(undefined);
    const saved = after && 'receipt' in after ? after.receipt : undefined;
    const observed = after && 'observed' in after ? after.observed : undefined;
    if (after) setRead(undefined);
    try {
      if (after && !observed)
        await nextVisibleRead(controller.signal, !isContextReview && saved?.kind === 'pending' ? 450 : 0);
      const append = !!cursor && !after && !!current?.page;
      const turn = await readSparseWindows<CandidateRead>({
        cursor: cursor ?? null,
        signal: controller.signal,
        current: work.live,
        history: cursor && !after ? history.current : undefined,
        read: async (address) => {
          const value =
            observed && address === (cursor ?? null)
              ? observed
              : await transport.read(field || undefined, address ?? undefined, session.current, work, slot);
          if (work.live() && value.ok) session.current = value.session ?? session.current;
          return value;
        },
        next: (value) =>
          value.ok &&
          value.page &&
          (exactCandidate
            ? !value.page.candidates.some((item) => item.id === exactCandidate)
            : !value.page.candidates.length)
            ? value.page.next
            : null,
      });
      if (!work.live()) return;
      const next =
        turn.value.ok && turn.value.page?.next && seenCursor(turn.history, turn.value.page.next)
          ? { ...turn.value, page: { ...turn.value.page, next: null } }
          : turn.value;
      history.current = turn.history;
      if (exactCandidate || after || !next.ok) exactPage.current = turn.cursor ?? undefined;
      if (!next.ok) {
        setFailure(next);
        if (next.clearPrivate || next.reason === 'denied') withdrawPrivateReview();
        else {
          setRead(undefined);
          setReceipt(saved);
        }
        return;
      }
      const observedSession = next.session ?? session.current;
      session.current = observedSession;
      if (!hasExactCandidate(next, field)) {
        if (!isContextReview) withdrawPrivateReview();
        else {
          setRead(undefined);
          setCandidate(undefined);
        }
        if (
          exactCandidate &&
          next.page?.next &&
          turn.reason === 'limit' &&
          !next.page.candidates.some((item) => item.id === exactCandidate)
        ) {
          session.current = observedSession;
          history.current = turn.history;
          setNextExact(next.page.next);
        } else setFailure({ ok: false, reason: 'unavailable' });
        return;
      }
      if (!append) addresses.current.clear();
      for (const item of next.page?.candidates ?? []) addresses.current.set(item.id, turn.cursor ?? undefined);
      if (!exactCandidate) exactPage.current = undefined;
      setRead(
        append && current?.page && next.page
          ? {
              ...next,
              page: {
                ...next.page,
                candidates: [
                  ...new Map(
                    [...current.page.candidates, ...next.page.candidates].map((item) => [item.id, item]),
                  ).values(),
                ],
              },
            }
          : next,
      );
      follow.current = undefined;
      if (after && 'refusal' in after) setFailure(after.refusal);
      if (after && 'receipt' in after) {
        // The command receipt survives separately. Only this current observation can describe public rank.
        const { command } = after;
        const kind =
          isContextReview || command.operation === 'reject'
            ? after.receipt.kind
            : command.operation === 'accept'
              ? candidateIsPublic(next.public, field, command.candidate, slot)
                ? 'selected'
                : 'accepted'
              : sameCandidateSelection(publicCandidateSelection(next.public, field, slot), command.selection ?? [])
                ? 'selected'
                : 'pending';
        if (!isContextReview && kind === 'pending') follow.current = after;
        setReceipt({ ok: true, kind, public: next.public });
      }
      if (isContextReview)
        setModes((previous) => ({
          ...previous,
          [field]:
            previous[field] ??
            next.page?.adoption?.mode ??
            (next.contextReview?.context.kind === 'community'
              ? (next.contextReview.context.defaults[field] ?? 'inherit')
              : 'replace'),
        }));
      if (field)
        setDrafts((previous) => ({
          ...previous,
          [field]: refreshCandidateDraft(
            previous[field],
            next.contextReview
              ? next.contextReview.selected.flatMap((statement) =>
                  statement.rank === 'normal' || statement.rank === 'preferred'
                    ? [{ candidate: statement.id, rank: statement.rank }]
                    : [],
                )
              : publicCandidateSelection(next.public, field, slot),
          ),
        }));
      if (exactCandidate) {
        setLifecycleCandidate(exactCandidate);
        setCandidate(next.page?.candidates.find((item) => item.id === exactCandidate && item.retracted === null));
      }
    } catch {
      if (!work.live()) return;
      setRead(undefined);
      setReceipt(saved);
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!work.live()) return;
      setBusy(false);
      running.current = false;
    }
  }

  useEffect(() => {
    if (!work.live()) return;
    if (!target) {
      openedTarget.current = null;
      return;
    }
    if (openedTarget.current === target || running.current || request.current) return;
    // An explicit exact-target handoff requests this same bounded read. Keep its identity across
    // rerenders/StrictMode, and defer retargeting until an active read or frozen command finishes.
    openedTarget.current = target;
    exactPage.current = undefined;
    void load(initialProperty);
  });

  useEffect(() => {
    if (!work.live()) return;
    if (confirmation) confirmationRegion.current?.focus();
    else if (restoreConfirmationFocus.current) {
      restoreConfirmationFocus.current = false;
      confirmationTrigger.current?.focus();
    }
  }, [confirmation]);

  function openConfirmation(operation: CandidateCommand['operation'], trigger: HTMLButtonElement) {
    if (
      !work.live() ||
      locked ||
      running.current ||
      request.current ||
      contribution.current ||
      (operation === 'adopt' && pendingSelection)
    )
      return;
    follow.current = undefined;
    setReceipt(undefined);
    setFailure(undefined);
    currentReview.current.blocked = true;
    confirmationTrigger.current = trigger;
    setComparisonId(null);
    setConfirmation(operation);
  }

  function cancelConfirmation() {
    if (!work.live() || running.current || request.current) return;
    restoreConfirmationFocus.current = true;
    setConfirmation(null);
  }

  async function confirm() {
    const selectedAvailability =
      confirmation === 'accept'
        ? acceptanceAvailability
        : confirmation === 'reject'
          ? rejectionAvailability
          : selectionAvailability;
    if (
      !work.live() ||
      !current?.page ||
      !confirmation ||
      contribution.current ||
      running.current ||
      (confirmation === 'adopt' ? !valid : !candidate) ||
      (actionObservationRequired && (selectedAvailability !== 'allowed' || subjectActionUnavailable)) ||
      (selectedAvailability !== undefined && selectedAvailability !== 'allowed')
    )
      return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    feedback.expectResult(work.live);
    try {
      const address = exactPage.current ?? (candidate && addresses.current.get(candidate.id));
      let prepared = current;
      if (actionObservationRequired && !request.current) {
        const latest = await transport.read(property, address, session.current, work, slot);
        if (!work.live()) return;
        if (!latest.ok) {
          if (!isContextReview && (latest.clearPrivate || latest.reason === 'denied')) withdrawPrivateReview();
          setActionFailure(latest.reason === 'denied' ? 'denied' : 'unavailable');
          restoreConfirmationFocus.current = true;
          setConfirmation(null);
          return;
        }
        if (!isContextReview && !hasExactCandidate(latest, property)) {
          withdrawPrivateReview();
          setFailure({ ok: false, reason: 'unavailable' });
          restoreConfirmationFocus.current = true;
          setConfirmation(null);
          return;
        }
        session.current = latest.session ?? session.current;
        setRead(latest);
        setActionFailure(undefined);
        const latestCandidate = latest.page?.candidates.find((item) => item.id === candidate?.id);
        const changedHead =
          confirmation === 'adopt'
            ? latest.page?.adoption?.head !== current.page.adoption?.head
            : !latestCandidate || latestCandidate.head !== candidate?.head || latestCandidate.retracted !== null;
        if (changedHead) {
          await readPage(property, address, { refusal: { ok: false, reason: 'stale' }, observed: latest });
          return;
        }
        prepared = latest;
        const latestAvailability = nativeOperationAvailability(
          latest.actions?.context,
          confirmation === 'adopt' ? 'context:adopt' : 'context:accept',
          confirmation === 'adopt'
            ? 'subject.adopt'
            : confirmation === 'accept'
              ? 'subject.accept_candidate'
              : 'subject.reject_candidate',
        );
        const latestSubjectUnavailable = !!context && (!latest.actions || latest.actions.subject.state !== 'available');
        if (latestSubjectUnavailable || latestAvailability !== 'allowed') {
          const unavailable = latestSubjectUnavailable || latestAvailability === 'unavailable';
          setActionFailure(unavailable ? 'unavailable' : 'denied');
          restoreConfirmationFocus.current = true;
          setConfirmation(null);
          return;
        }
      }
      request.current ??= freezeCommand({
        id,
        expectedReader: work.reader,
        property,
        // Adoption uses selection; candidate is retained for compatibility with existing scalar callers.
        candidate: candidate?.id ?? draft?.selection[0]?.candidate ?? id,
        operation: confirmation,
        head: confirmation === 'adopt' ? (prepared.page?.adoption?.head ?? null) : candidate!.head,
        key: crypto.randomUUID(),
        ...(confirmation === 'adopt'
          ? { selection: isContextReview && mode !== 'replace' ? [] : structuredClone(draft!.selection) }
          : {}),
        ...(session.current ? { session: session.current } : {}),
        ...(slot ? { slot: structuredClone(slot) } : {}),
        ...(context ? { context, mode } : {}),
      });
      const command = request.current;
      const next = await transport.confirm(command, work);
      if (!work.live()) return;
      if (!next.ok) {
        setFailure(next);
        // An uncertain retry keeps the exact payload, old heads and key. A conflict never retries itself.
        if (next.reason !== 'unavailable') {
          setConfirmation(null);
          request.current = null;
        }
        if (next.clearPrivate || next.reason === 'denied') withdrawPrivateReview();
        else if (next.reason === 'stale' || next.reason === 'invalid') {
          await readPage(property, address, { refusal: next });
        }
      } else {
        session.current = next.session ?? session.current;
        request.current = null;
        await readPage(property, address, { command, receipt: next });
      }
    } catch {
      if (!work.live()) return;
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!work.live()) return;
      setBusy(false);
      running.current = false;
    }
  }

  function edit(choice: string, rank: 'normal' | 'preferred' | null) {
    if (!work.live() || locked || !draft) return;
    follow.current = undefined;
    setReceipt(undefined);
    setFailure(undefined);
    setDrafts((previous) => ({
      ...previous,
      [property]:
        introductions && rank
          ? introductions.select(previous[property]!, choice)
          : editCandidateDraft(previous[property]!, choice, rank),
    }));
  }

  const selectedIds = new Set(publicStatements.map((statement) => statement.id));
  const statusLabels = {
    retracted: m.candidate_retracted,
    rejected: m.candidate_rejected_state,
    selected: isContextReview ? m.context_selected : m.candidate_selected,
    pending: isContextReview ? m.context_pending : m.candidate_pending,
    accepted: m.candidate_unselected,
    undecided: m.candidate_unresolved,
  };
  function reviewState(item: Candidate): keyof typeof statusLabels {
    if (item.retracted !== null) return 'retracted';
    if (item.decision === 'rejected') return 'rejected';
    if (selectedIds.has(item.id)) return 'selected';
    if (item.rank === 'normal' || item.rank === 'preferred') return 'pending';
    return item.decision === 'accepted' ? 'accepted' : 'undecided';
  }

  // An exact handoff admits only its own comparison, even when the read also carries other draft choices.
  const loaded = current?.page?.candidates ?? [];
  const suggestions = exactCandidate ? loaded.filter((item) => item.id === exactCandidate) : loaded;
  const position = candidate ? suggestions.findIndex((item) => item.id === candidate.id) : -1;
  const undecided = suggestions.find((item, index) => index > position && reviewState(item) === 'undecided');

  function decisionOffered(item: Candidate, operation: 'accept' | 'reject') {
    return (
      !readOnlyComparison &&
      item.retracted === null &&
      item.decision !== (operation === 'accept' ? 'accepted' : 'rejected') &&
      actionAllowed(operation)
    );
  }

  function decisionDisabled(availability: typeof acceptanceAvailability) {
    return (
      locked ||
      (!!context && (subjectActionUnavailable || availability !== 'allowed')) ||
      availability === 'denied' ||
      availability === 'unavailable'
    );
  }

  function decisionLabel(item: Candidate) {
    if (locked || item.retracted !== null) return null;
    if (!current?.actions || actionProjectionUnavailable || actionFailure === 'unavailable')
      return m.wikicandidate_unknown({}, options);
    const accept = decisionOffered(item, 'accept') && !decisionDisabled(acceptanceAvailability);
    const reject = decisionOffered(item, 'reject') && !decisionDisabled(rejectionAvailability);
    if (accept && reject) return m.wikicandidate_decide({}, options);
    if (accept) return m.wikicandidate_accept({}, options);
    if (reject) return m.wikicandidate_reject({}, options);
    return acceptanceAvailability === 'unavailable' || rejectionAvailability === 'unavailable'
      ? m.wikicandidate_unknown({}, options)
      : m.wikicandidate_read_only({}, options);
  }

  function summary(item: Candidate, readOnly = false) {
    const status = reviewState(item);
    const decision = readOnly || readOnlyComparison ? null : decisionLabel(item);
    return (
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className={status === 'undecided' ? 'font-semibold text-primary' : 'font-medium'}>
          {status === 'undecided' && item.decision === 'abstained'
            ? m.relation_evidence_abstained({}, options)
            : statusLabels[status]({}, options)}
        </span>
        {(status === 'selected' || status === 'pending') && item.decision === 'accepted' && (
          <span>{m.relation_evidence_accepted({}, options)}</span>
        )}
        <span className="text-muted-foreground">
          {item.statement.references.some((group) => group.parts.length > 0)
            ? m.wikicandidate_cited({}, options)
            : m.wikicandidate_uncited({}, options)}
        </span>
        {decision && <span className="text-muted-foreground">{decision}</span>}
      </div>
    );
  }

  function positionLabel(index: number) {
    return exactCandidate
      ? m.wikicandidate_target({}, options)
      : m.wikicandidate_number({ number: String(index + 1) }, options);
  }

  // The second suggestion is a reading aid only. Resolve its identity against this same admitted field.
  const alternatives =
    candidate && position >= 0 && !exactCandidate && !locked
      ? suggestions.flatMap((item, index) =>
          item.id !== candidate.id && item.retracted === null && item.statement.property.id === property
            ? [{ item, label: positionLabel(index) }]
            : [],
        )
      : [];
  const alternative = alternatives.find(({ item }) => item.id === comparisonId);
  const currentLabel = isContextReview ? m.context_selected_values({}, options) : m.candidate_current({}, options);
  const decisionTarget =
    position >= 0 && suggestions.length > 1
      ? m.rwreviewevidence_target({ number: String(position + 1) }, options)
      : null;

  // Enter an explicitly opened receipt review immediately, then follow its exact
  // comparison only while the reader has stayed at the loading region.
  useEffect(() => {
    if (!reviewTrigger || !work.live()) return;
    const region = reviewRegion.current;
    if (!region) return;
    if (candidate) {
      if (document.activeElement !== region) return;
      const heading = comparison.current?.querySelector('h3');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView?.({ block: 'start' });
    } else if (document.activeElement === reviewTrigger) {
      region.focus({ preventScroll: true });
      region.scrollIntoView?.({ block: 'start' });
    }
  }, [candidate, reviewTrigger, work]);

  function compare(item: Candidate) {
    if (!work.live() || locked || running.current || item.retracted !== null) return;
    const select = () => {
      setReceipt(undefined);
      follow.current = undefined;
      setFailure(undefined);
      reviewFocus.current = 'comparison';
      setComparisonId(null);
      setCandidate(item);
      setLifecycleCandidate(item.id);
    };
    if (item.id === currentReview.current.lifecycleCandidate) select();
    else replaceReview(select);
  }

  useEffect(() => {
    const destination = reviewFocus.current;
    reviewFocus.current = null;
    if (!work.live() || !destination) return;
    if (destination === 'comparison') {
      const heading = comparison.current?.querySelector('h3');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView?.({ block: 'start' });
    } else lastReviewButton.current?.focus();
  }, [candidate, work]);

  const jump = suggestions.length > 1 && undecided && (
    <Button
      className="ui-control"
      type="button"
      variant="outline"
      disabled={locked || (sending && undecided.id !== lifecycleCandidate)}
      onClick={() => compare(undecided)}
    >
      {candidate ? m.wikicandidate_next({}, options) : m.wikicandidate_first({}, options)}
    </Button>
  );

  const relationSlot = !!(slot?.target || slot?.sameAs || slot?.key);
  const contextLabel = pageText(current?.contextReview?.context.labels, locale);
  const confirmationContent = confirmation && current && (
    <section
      ref={confirmationRegion}
      tabIndex={-1}
      aria-labelledby={confirmationTitle}
      aria-describedby={
        confirmation === 'adopt' || !candidate
          ? `${confirmationTitle}-scope ${confirmationTitle}-effect`
          : `${confirmationTitle}-scope ${confirmationTitle}-statement ${confirmationTitle}-effect`
      }
      className="flex min-w-0 scroll-mt-24 flex-col gap-3 rounded-lg bg-muted/40 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ContentItemHeading level={4} id={confirmationTitle} className="font-semibold">
        {m.candidate_confirm_title({ action }, options)}
      </ContentItemHeading>
      <div id={`${confirmationTitle}-scope`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <bdi className="font-semibold">{current.fields.find((field) => field.id === property)?.label || property}</bdi>
        <bdi lang={isContextReview ? contextLabel.lang : undefined} className="text-muted-foreground">
          {isContextReview ? contextLabel.text || m.context_unnamed({}, options) : m.context_global({}, options)}
        </bdi>
        {confirmation !== 'adopt' && decisionTarget && <span>{decisionTarget}</span>}
        {confirmation === 'adopt' && (
          <span>
            {!isContextReview
              ? m.candidate_confirm_head({ head: current.page?.adoption?.head?.toString() ?? '—' }, options)
              : mode === 'inherit'
                ? m.context_inherit({}, options)
                : mode === 'suppress'
                  ? m.context_suppress({}, options)
                  : m.context_replace({}, options)}
          </span>
        )}
      </div>
      {confirmation !== 'adopt' && candidate && (
        <ConfirmationStatement
          summaryId={`${confirmationTitle}-statement`}
          statement={candidate.statement}
          related={(current.contextReview?.reading ?? current.public).related}
          names={current.names}
          locale={locale}
          subject={id}
          documents={documents?.candidates}
        />
      )}
      <p id={`${confirmationTitle}-effect`} className="text-sm leading-relaxed">
        {confirmation === 'accept'
          ? m.rwreviewoutcome_accept({}, options)
          : confirmation === 'reject'
            ? m.rwreviewoutcome_reject({}, options)
            : isContextReview && mode !== 'replace'
              ? m.context_empty_selection({}, options)
              : !draft?.selection.length
                ? m.rwreviewoutcome_clear({}, options)
                : isContextReview || relationSlot
                  ? m.context_confirm_replace({}, options)
                  : m.candidate_confirm_replace({}, options)}
        {confirmation === 'adopt' && relationSlot && ` ${m.relation_slot_hint({}, options)}`}
      </p>
      {confirmation === 'adopt' && mode === 'replace' && !!draft?.selection.length && (
        <ul className="min-w-0 space-y-3">
          {draft.selection.map((entry) => {
            const index = suggestions.findIndex((item) => item.id === entry.candidate);
            const selected = publicStatements.find((item) => item.id === entry.candidate);
            // Exact visits may retain other draft choices without admitting their private comparison.
            const statement = suggestions[index]?.statement ?? selected ?? choices.get(entry.candidate)?.statement;
            return (
              <li key={entry.candidate} className="min-w-0">
                {index >= 0 && suggestions.length > 1 && (
                  <p className="text-sm text-muted-foreground">{positionLabel(index)}</p>
                )}
                {statement ? (
                  <ConfirmationStatement
                    statement={statement}
                    related={(current.contextReview?.reading ?? current.public).related}
                    names={current.names}
                    locale={locale}
                    subject={id}
                    documents={index < 0 && selected ? documents?.public : documents?.candidates}
                    replacementRank={entry.rank}
                    candidate={index >= 0}
                    showEvidence={index >= 0 || !!selected}
                  />
                ) : (
                  <p>
                    {m.candidate_choice_unresolved({}, options)} {ranks[entry.rank]({}, options)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {confirmation === 'adopt' && <p className="text-sm">{m.rwreviewoutcome_readback({}, options)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          className="ui-control"
          type="button"
          disabled={busy || !!request.current}
          onClick={() => void confirm()}
        >
          {action}
        </Button>
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={busy || !!request.current}
          onClick={cancelConfirmation}
        >
          {m.candidate_cancel({}, options)}
        </Button>
      </div>
    </section>
  );

  function comparisonNotice() {
    if (!readOnlyComparison) return m.candidate_action_denied({}, options);
    if (!candidate) return null;
    if (candidate.decision === 'accepted') return m.changes_accepted_detail({}, options);
    if (candidate.decision === 'rejected') return m.changes_rejected_detail({}, options);
    if (candidate.decision === 'abstained') return m.changes_abstained_detail({}, options);
    return m.candidate_read_only_comparison({}, options);
  }
  const notice =
    actionDenied &&
    (actionObservationRequired
      ? current && !actionProjectionUnavailable && !actionFailure
      : current?.actions && !actionReadUnavailable) &&
    comparisonNotice();

  const panel = (
    <CandidateReviewPanel
      locale={locale}
      region={reviewRegion}
      focusable={!!reviewTrigger}
      intro={!exactCandidate && !isContextReview && !readOnlyComparison}
      returnHref={!busy && confirmation === null && !request.current ? safeReturnHref : undefined}
      returnLabel={returnLabel}
      canReturn={() => work.live() && !busy && confirmation === null && !request.current}
      status={
        <>
          {returnUnavailable && <p role="status">{m.candidate_unavailable({}, options)}</p>}
          {!actionObservationRequired && current && actionReadUnavailable && (
            <div role="status" className="space-y-2">
              <p>{m.candidate_actions_unavailable({}, options)}</p>
              <Button
                className="ui-control"
                variant="outline"

                disabled={busy || sending || !!request.current}
                onClick={() => void load()}
              >
                {m.candidate_reload({}, options)}
              </Button>
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
        </>
      }
    >
      {!opened ? (
        <CandidateReviewEntry
          locale={locale}
          entryRef={entryRef}
          onOpen={() => {
            followEntry.current = true;
            void load();
          }}
        />
      ) : (
        <>
          {busy && <p role="status">{m.candidate_loading({}, options)}</p>}
          {nextExact && (
            <div className="space-y-2">
              <p role="status">{m.correction_exact_missing({}, options)}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="ui-control"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    followEntry.current = true;
                    void load(property, nextExact);
                  }}
                >
                  {m.candidate_more({}, options)}
                </Button>
                <Button className="ui-control" variant="ghost" disabled={busy} onClick={() => void load()}>
                  {m.candidate_reload({}, options)}
                </Button>
              </div>
            </div>
          )}
          {failure && (
            <div
              ref={feedback.outcome}
              tabIndex={-1}
              role="alert"
              className="space-y-2 border-s-2 border-destructive/50 ps-3"
            >
              <p>
                {failure.reason === 'stale'
                  ? m.candidate_draft_stale({}, options)
                  : failure.reason === 'denied'
                    ? m.candidate_denied({}, options)
                    : failure.reason === 'invalid'
                      ? m.candidate_invalid({}, options)
                      : follow.current
                        ? m.candidate_current_unavailable({}, options)
                        : exactCandidate && !request.current
                          ? m.provider_missing({}, options)
                          : m.candidate_unavailable({}, options)}
              </p>
              {follow.current && 'refusal' in follow.current && !current && (
                <p>
                  {follow.current.refusal.reason === 'stale'
                    ? m.candidate_draft_stale({}, options)
                    : m.candidate_invalid({}, options)}
                </p>
              )}
              {(!current || request.current) && (
                <Button
                  className="ui-control"
                  variant="outline"
                  disabled={busy || sending}
                  onClick={() => void (request.current ? confirm() : load())}
                >
                  {request.current ? m.candidate_retry({}, options) : m.candidate_reload({}, options)}
                </Button>
              )}
            </div>
          )}
          {(actionFailure || actionProjectionUnavailable) && (
            <div role="status" className="space-y-2 rounded-lg bg-muted/40 p-3">
              <p>
                {actionFailure === 'denied'
                  ? m.candidate_action_denied({}, options)
                  : m.candidate_actions_unavailable({}, options)}
              </p>
              <Button className="ui-control" variant="outline" disabled={busy || sending} onClick={() => void load()}>
                {m.candidate_reload({}, options)}
              </Button>
            </div>
          )}
          {receipt && (
            <div
              ref={failure ? undefined : feedback.outcome}
              tabIndex={-1}
              role="status"
              className="scroll-my-24 space-y-2 rounded-lg bg-muted/40 p-3 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {receipt.contextRefreshFailed && <p>{m.context_read_unavailable({}, options)}</p>}
              <p>
                {isContextReview && confirmation === null && receipt.kind !== 'accepted' && receipt.kind !== 'rejected'
                  ? m.context_saved({}, options)
                  : receipt.kind === 'selected'
                    ? m.candidate_selection_confirmed({}, options)
                    : receipt.kind === 'accepted'
                      ? isContextReview
                        ? m.context_accepted({}, options)
                        : m.candidate_accepted({}, options)
                      : receipt.kind === 'rejected'
                        ? isContextReview
                          ? m.context_rejected({}, options)
                          : m.candidate_rejected({}, options)
                        : m.candidate_pending({}, options)}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {!isContextReview && receipt.kind === 'selected' && receipt.public && (
                  <a
                    className="ui-touch-target underline underline-offset-4"
                    href={
                      subjectHref(
                        { id: receipt.public.subject.id, label: pageText(receipt.public.subject.labels, locale).text },
                        locale,
                      ).href
                    }
                  >
                    {m.candidate_view_public({}, options)}
                  </a>
                )}
                {pendingSelection && !failure && (
                  <Button
                    className="ui-control"
                    variant="outline"
                    disabled={busy || sending}
                    onClick={() => void load()}
                  >
                    {m.candidate_reload({}, options)}
                  </Button>
                )}
              </div>
            </div>
          )}
          {current && (
            <>
              {!(exactCandidate && candidate) && (
                <Field>
                  <FieldLabel htmlFor="candidate-field">{m.candidate_field({}, options)}</FieldLabel>
                  <SharedSelect.Select
                    value={property || null}
                    disabled={locked || sending || !!exactCandidate || !!slot}
                    items={[
                      { value: null, label: m.candidate_choose_field({}, options) },
                      ...current.fields.map((field) => ({ value: field.id, label: field.label })),
                    ]}
                    onValueChange={(value) => load(value ?? '')}
                  >
                    <SharedSelect.SelectTrigger id="candidate-field" className="w-full">
                      <SharedSelect.SelectValue />
                    </SharedSelect.SelectTrigger>
                    <SharedSelect.SelectContent>
                      <SharedSelect.SelectGroup>
                        <SharedSelect.SelectItem value={null}>
                          {m.candidate_choose_field({}, options)}
                        </SharedSelect.SelectItem>
                        {current.fields.map((field) => (
                          <SharedSelect.SelectItem key={field.id} value={field.id}>
                            {field.label}
                          </SharedSelect.SelectItem>
                        ))}
                      </SharedSelect.SelectGroup>
                    </SharedSelect.SelectContent>
                  </SharedSelect.Select>
                </Field>
              )}
              {isContextReview && <ContextComparisonView read={current} property={property} locale={locale} />}
              {current.page && (
                <>
                  <div className="space-y-3">
                    {!isContextReview && !readOnlyComparison && (
                      <p className="text-sm text-muted-foreground">{m.candidate_compare_hint({}, options)}</p>
                    )}
                    {!suggestions.length && (
                      <p>{exactCandidate ? m.correction_exact_missing({}, options) : m.candidate_empty({}, options)}</p>
                    )}
                    {!candidate && suggestions.length > 0 && (
                      <>
                        {suggestions.length > 1 && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <ContentItemHeading level={3} className="font-semibold">
                              {m.wikicandidate_loaded({}, options)}
                            </ContentItemHeading>
                            {jump}
                          </div>
                        )}
                        <ul className="divide-y border-y">
                          {suggestions.map((item, index) => (
                            <li key={item.id} className="min-w-0">
                              <ContentItemFrame
                                as="div"
                                className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-x-4"
                                data-candidate-item
                              >
                                <div id={`${overviewId}-row-${index}`} className="min-w-0 space-y-1">
                                  <p className="text-xs font-medium text-muted-foreground">{positionLabel(index)}</p>
                                  <ReviewValue
                                    candidate
                                    snak={watchEvidence(item.statement, watches)}
                                    related={(current.contextReview?.reading ?? current.public).related}
                                    locale={locale}
                                    subject={id}
                                    documents={documents?.candidates}
                                  />
                                  {summary(item)}
                                </div>
                                <Button
                                  type="button"
                                  ref={lifecycleCandidate === item.id ? lastReviewButton : undefined}
                                  aria-describedby={`${overviewId}-row-${index}`}
                                  variant="outline"
                                  className="ui-control scroll-mt-28 justify-self-start"
                                  disabled={
                                    locked || item.retracted !== null || (sending && item.id !== lifecycleCandidate)
                                  }
                                  onClick={() => compare(item)}
                                >
                                  {m.candidate_review({}, options)}
                                </Button>
                                <div className="min-w-0 sm:col-span-2">
                                  <CandidateProvenance
                                    watches={watches}
                                    candidate={item}
                                    read={current}
                                    locale={locale}
                                    compact={suggestions.length > 1}
                                  />
                                </div>
                              </ContentItemFrame>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                    {!exactCandidate && current.page.next && (
                      <Button
                        className="ui-control"
                        variant="outline"

                        disabled={locked || sending}
                        onClick={() => void load(property, current.page!.next!)}
                      >
                        {m.candidate_more({}, options)}
                      </Button>
                    )}
                  </div>
                  {candidate && (
                    <div ref={comparison} className="space-y-4">
                      <ContentItemHeading
                        level={3}
                        tabIndex={-1}
                        className="scroll-mt-16 rounded-sm font-semibold md:scroll-mt-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {current.fields.find((field) => field.id === property)?.label}
                        {position >= 0 && (
                          <span className="ms-2 text-sm text-muted-foreground">{positionLabel(position)}</span>
                        )}
                      </ContentItemHeading>
                      {alternatives.length > 0 && (
                        <Field className="min-w-0 gap-1 sm:max-w-sm">
                          <FieldLabel htmlFor={`${overviewId}-compare`}>
                            {m.rwreviewevidence_compare({}, options)}
                          </FieldLabel>
                          <SharedSelect.Select
                            value={alternative?.item.id ?? 'current'}
                            items={[
                              { value: 'current', label: currentLabel },
                              ...alternatives.map(({ item, label }) => ({ value: item.id, label })),
                            ]}
                            onValueChange={(value) => {
                              if (!work.live() || locked || running.current) return;
                              setComparisonId(alternatives.find(({ item }) => item.id === value)?.item.id ?? null);
                            }}
                          >
                            <SharedSelect.SelectTrigger
                              id={`${overviewId}-compare`}
                              aria-describedby={alternative ? `${overviewId}-target` : undefined}
                              className="w-full min-w-0"
                            >
                              <SharedSelect.SelectValue />
                            </SharedSelect.SelectTrigger>
                            <SharedSelect.SelectContent>
                              <SharedSelect.SelectGroup>
                                <SharedSelect.SelectItem value="current">{currentLabel}</SharedSelect.SelectItem>
                                {alternatives.map(({ item, label }) => (
                                  <SharedSelect.SelectItem key={item.id} value={item.id}>
                                    {label}
                                  </SharedSelect.SelectItem>
                                ))}
                              </SharedSelect.SelectGroup>
                            </SharedSelect.SelectContent>
                          </SharedSelect.Select>
                        </Field>
                      )}
                      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                        <ContentItemFrame
                          as="div"
                          className="min-w-0 space-y-2 border-t border-border pt-3"
                          key={alternative?.item.id ?? 'current'}
                          data-candidate-panel={alternative ? 'alternative' : 'current'}
                        >
                          <ContentItemHeading level={4} className="text-sm font-semibold">
                            {alternative
                              ? m.rwreviewevidence_reference({ suggestion: alternative.label }, options)
                              : currentLabel}
                          </ContentItemHeading>
                          {alternative ? (
                            <SuggestionEvidence
                              watches={watches}
                              item={alternative.item}
                              read={current}
                              locale={locale}
                              subject={id}
                              documents={documents?.candidates}
                              status={summary(alternative.item, true)}
                            />
                          ) : !publicRead ? (
                            <p>{m.candidate_public_unconfirmed({}, options)}</p>
                          ) : publicStatements.length ? (
                            displayedStatements.map((statement) => (
                              <div key={statement.id} className="min-w-0 space-y-2 border-b pb-3 last:border-0">
                                <ReviewValue
                                  snak={statement}
                                  related={publicRead.related}
                                  locale={locale}
                                  subject={id}
                                  documents={documents?.public}
                                />
                                <StatementEvidence
                                  statement={statement}
                                  related={publicRead.related}
                                  names={current.names}
                                  locale={locale}
                                />
                                {statement.references.length ? (
                                  <StatementReferences
                                    statement={statement}
                                    related={publicRead.related}
                                    names={current.names}
                                    locale={locale}
                                  />
                                ) : (
                                  <p className="text-sm text-muted-foreground">
                                    {m.wikicandidate_uncited({}, options)}
                                  </p>
                                )}
                              </div>
                            ))
                          ) : (
                            <p>
                              {isContextReview ? m.context_no_values({}, options) : m.candidate_no_current({}, options)}
                              {!isContextReview && !!slot?.target && ` ${m.relation_slot_hint({}, options)}`}
                            </p>
                          )}
                        </ContentItemFrame>
                        <ContentItemFrame
                          as="div"
                          className="min-w-0 space-y-2 border-t border-primary/40 pt-3"
                          key={candidate.id}
                          data-candidate-panel="proposed"
                        >
                          <ContentItemHeading level={4} className="text-sm font-semibold">
                            {m.candidate_proposed({}, options)}
                          </ContentItemHeading>
                          <SuggestionEvidence
                            watches={watches}
                            item={candidate}
                            read={current}
                            locale={locale}
                            subject={id}
                            documents={documents?.candidates}
                            status={summary(candidate)}
                          />
                        </ContentItemFrame>
                      </div>
                      <div className="flex flex-col gap-3">
                        {alternative && (
                          <p id={`${overviewId}-target`} className="text-sm font-semibold">
                            {decisionTarget}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {onRepair &&
                            !isContextReview &&
                            candidate.id === exactCandidate &&
                            publicRead?.subject.type === 'bf:Instance' &&
                            isRejectedEditionDate(candidate) && (
                              <Button
                                className="ui-control"
                                type="button"
                                variant="outline"
                                disabled={locked}
                                onClick={(event) => {
                                  if (work.live()) onRepair(candidate, work, session.current, event.currentTarget);
                                }}
                              >
                                {m.correction_title({}, options)}
                              </Button>
                            )}
                          {decisionOffered(candidate, 'accept') && (
                            <Button
                              className="ui-control"
                              variant="outline"
                              disabled={!!activity || decisionDisabled(acceptanceAvailability)}
                              onClick={(event) => openConfirmation('accept', event.currentTarget)}
                            >
                              {m.candidate_accept({}, options)}
                            </Button>
                          )}
                          {decisionOffered(candidate, 'reject') && (
                            <Button
                              className="ui-control"
                              variant="outline"
                              disabled={!!activity || decisionDisabled(rejectionAvailability)}
                              onClick={(event) => openConfirmation('reject', event.currentTarget)}
                            >
                              {m.candidate_reject({}, options)}
                            </Button>
                          )}
                          {jump}
                          {!exactCandidate && (
                            <Button
                              className="ui-control"
                              type="button"
                              variant="outline"
                              disabled={locked}
                              onClick={() => {
                                if (!work.live() || locked) return;
                                reviewFocus.current = 'list';
                                setComparisonId(null);
                                setCandidate(undefined);
                              }}
                            >
                              {m.candidate_back({}, options)}
                            </Button>
                          )}
                        </div>
                        {confirmation !== 'adopt' && confirmationContent}
                      </div>
                    </div>
                  )}
                  {draft && selectionAvailability !== 'denied' && (
                    <section
                      aria-label={
                        isContextReview ? m.context_draft({}, options) : m.candidate_selection_draft({}, options)
                      }
                      className="min-w-0"
                    >
                      <ContentItemFrame
                        as="div"
                        className="flex min-w-0 flex-col gap-3 p-3 sm:p-4"
                        data-candidate-draft
                      >
                        <ContentItemHeading level={3} className="font-semibold">
                          {isContextReview ? m.context_draft({}, options) : m.candidate_selection_draft({}, options)}
                        </ContentItemHeading>
                        {isContextReview && current.contextReview && (
                          <Field>
                            <FieldLabel htmlFor="context-mode">{m.context_mode({}, options)}</FieldLabel>
                            <SharedSelect.Select
                              value={mode}
                              disabled={locked}
                              items={[
                                { value: 'replace', label: m.context_replace({}, options) },
                                ...(current.contextReview.context.kind === 'community'
                                  ? [
                                      { value: 'inherit', label: m.context_inherit({}, options) },
                                      { value: 'suppress', label: m.context_suppress({}, options) },
                                    ]
                                  : []),
                              ]}
                              onValueChange={(value) => {
                                if (value !== null && work.live()) {
                                  setModes((previous) => ({ ...previous, [property]: value as typeof mode }));
                                }
                              }}
                            >
                              <SharedSelect.SelectTrigger id="context-mode">
                                <SharedSelect.SelectValue />
                              </SharedSelect.SelectTrigger>
                              <SharedSelect.SelectContent>
                                <SharedSelect.SelectGroup>
                                  <SharedSelect.SelectItem value="replace">
                                    {m.context_replace({}, options)}
                                  </SharedSelect.SelectItem>
                                  {current.contextReview.context.kind === 'community' && (
                                    <>
                                      <SharedSelect.SelectItem value="inherit">
                                        {m.context_inherit({}, options)}
                                      </SharedSelect.SelectItem>
                                      <SharedSelect.SelectItem value="suppress">
                                        {m.context_suppress({}, options)}
                                      </SharedSelect.SelectItem>
                                    </>
                                  )}
                                </SharedSelect.SelectGroup>
                              </SharedSelect.SelectContent>
                            </SharedSelect.Select>
                          </Field>
                        )}
                        <p className="text-sm text-muted-foreground">
                          {isContextReview && mode !== 'replace'
                            ? m.context_empty_selection({}, options)
                            : introductions
                              ? m.subject_about_replace({}, options)
                              : isContextReview || relationSlot
                                ? m.context_replace_hint({}, options)
                                : m.candidate_replace_hint({}, options)}
                        </p>
                        <p className="text-sm">{m.candidate_selection_limit({ limit: String(maximum) }, options)}</p>
                        {(!isContextReview || mode === 'replace') && (
                          <ul className="divide-y divide-border border-y border-border">
                            {[...new Set([...choices.keys(), ...draft.selection.map((entry) => entry.candidate)])].map(
                              (choice) => {
                                const value = choices.get(choice);
                                const entry = draft.selection.find((entry) => entry.candidate === choice);
                                const canAdd = introductions
                                  ? introductions.canAdd(draft, choice, maximum)
                                  : draft.selection.length < maximum;
                                return (
                                  <li key={choice} className="min-w-0">
                                    <ContentItemFrame as="div" className="min-w-0 space-y-2 py-3" data-candidate-choice>
                                      <Field orientation="horizontal">
                                        <Checkbox
                                          id={`include-${choice}`}
                                          className="shrink-0"
                                          checked={!!entry}
                                          disabled={locked || (!entry && (!value?.eligible || !canAdd))}
                                          onCheckedChange={(checked) => edit(choice, checked ? 'normal' : null)}
                                        />
                                        <FieldLabel
                                          htmlFor={`include-${choice}`}
                                          className="min-w-0 flex-wrap [overflow-wrap:anywhere]"
                                        >
                                          <span>{m.candidate_include({}, options)}</span>
                                          {value?.statement.property.id === 'schema:image' ? (
                                            <span>{artworkStatementLabel(value.statement, locale)}</span>
                                          ) : value ? (
                                            <CandidateValue
                                              snak={watchEvidence(value.statement, watches)}
                                              {...(introductions ? { link: ConfirmationLabel } : {})}
                                              related={(current.contextReview?.reading ?? current.public).related}
                                              locale={locale}
                                              subject={id}
                                              documents={documents?.candidates}
                                            />
                                          ) : (
                                            <span>{m.candidate_choice_unresolved({}, options)}</span>
                                          )}
                                        </FieldLabel>
                                      </Field>
                                      {value?.statement.property.id === 'schema:image' && (
                                        <ArtworkStatementPreview
                                          statement={value.statement}
                                          locale={locale}
                                          variant="choice"
                                          candidate={!publicStatements.some((item) => item.id === choice)}
                                        />
                                      )}
                                      {entry && !introductions && (
                                        <Field>
                                          <FieldLabel htmlFor={`rank-${choice}`}>
                                            {m.candidate_rank({}, options)}
                                          </FieldLabel>
                                          <SharedSelect.Select
                                            value={entry.rank}
                                            disabled={locked || !value?.eligible}
                                            items={[
                                              { value: 'normal', label: m.candidate_rank_normal({}, options) },
                                              { value: 'preferred', label: m.candidate_rank_preferred({}, options) },
                                            ]}
                                            onValueChange={(value) => {
                                              if (value !== null) edit(choice, value as 'normal' | 'preferred');
                                            }}
                                          >
                                            <SharedSelect.SelectTrigger id={`rank-${choice}`}>
                                              <SharedSelect.SelectValue />
                                            </SharedSelect.SelectTrigger>
                                            <SharedSelect.SelectContent>
                                              <SharedSelect.SelectGroup>
                                                <SharedSelect.SelectItem value="normal">
                                                  {m.candidate_rank_normal({}, options)}
                                                </SharedSelect.SelectItem>
                                                <SharedSelect.SelectItem value="preferred">
                                                  {m.candidate_rank_preferred({}, options)}
                                                </SharedSelect.SelectItem>
                                              </SharedSelect.SelectGroup>
                                            </SharedSelect.SelectContent>
                                          </SharedSelect.Select>
                                        </Field>
                                      )}
                                    </ContentItemFrame>
                                  </li>
                                );
                              },
                            )}
                          </ul>
                        )}
                        {mode === 'replace' && !draft.selection.length && (
                          <p>
                            {relationSlot
                              ? m.rwreviewoutcome_clear({}, options)
                              : m.candidate_clear_selection({}, options)}
                          </p>
                        )}
                        {!valid && <p role="status">{m.candidate_selection_invalid({}, options)}</p>}
                        {actionAllowed('adopt') && (
                          <Button
                            variant="outline"
                            className="ui-control self-start"
                            disabled={
                              locked ||
                              !!activity ||
                              pendingSelection ||
                              !valid ||
                              (!!context && (subjectActionUnavailable || selectionAvailability !== 'allowed')) ||
                              selectionAvailability === 'unavailable'
                            }
                            onClick={(event) => openConfirmation('adopt', event.currentTarget)}
                          >
                            {isContextReview ? m.context_adopt({}, options) : m.candidate_adopt({}, options)}
                          </Button>
                        )}
                        {confirmation === 'adopt' && confirmationContent}
                      </ContentItemFrame>
                    </section>
                  )}
                </>
              )}
              {lifecycle && property && lifecycleCandidate && (
                <ContributionLifecycle
                  address={{
                    id,
                    candidate: lifecycleCandidate,
                    property,
                    ...(session.current ? { session: session.current } : {}),
                  }}
                  locale={locale}
                  localReview={{
                    report: reportContribution,
                    blocked: locked,
                    canChange: () =>
                      work.live() &&
                      !running.current &&
                      !request.current &&
                      !currentReview.current.blocked &&
                      currentReview.current.lifecycleCandidate === lifecycleCandidate,
                    fallbackFocus: () => reviewRegion.current?.querySelector<HTMLElement>('#candidate-field') ?? null,
                  }}
                  transport={{
                    change: (command) =>
                      work.live() ? lifecycle.change(command, work) : Promise.resolve({ ok: false, reason: 'denied' }),
                    read: (address) =>
                      work.live()
                        ? lifecycle.read(address, work)
                        : Promise.resolve({ subject: 'unavailable', candidate: 'unconfirmed', selected: null }),
                  }}
                  onClear={async () => {
                    if (!work.live()) return;
                    const withdrawn = lifecycleCandidate;
                    setComparisonId(null);
                    setCandidate((current) => (current?.id === withdrawn ? undefined : current));
                    setRead((current) => {
                      if (!current?.ok || !current.page) return current;
                      return {
                        ...current,
                        page: {
                          ...current.page,
                          candidates: current.page.candidates.filter((item) => item.id !== withdrawn),
                        },
                      };
                    });
                  }}
                />
              )}
            </>
          )}
          <Button
            className="ui-control"
            variant="outline"

            disabled={locked || sending}
            onClick={() => replaceReview(closeReview)}
          >
            {m.candidate_close({}, options)}
          </Button>
        </>
      )}
    </CandidateReviewPanel>
  );
  return property === 'schema:image' && current ? (
    <ArtworkProposal subject={id} locale={locale} selection={JSON.stringify(publicStatements.map((item) => item.id))}>
      {panel}
    </ArtworkProposal>
  ) : (
    panel
  );
}

type EvidenceProps = {
  statement: Candidate['statement'];
  related: ComponentProps<typeof CandidateValue>['related'];
  names: Extract<CandidateRead, { ok: true }>['names'];
  locale: string;
};

const ranks = {
  normal: m.candidate_rank_normal,
  preferred: m.candidate_rank_preferred,
  deprecated: m.changes_rank_deprecated,
};

function ReviewValue({
  candidate = false,
  ...props
}: ComponentProps<typeof ComparisonValue> & { candidate?: boolean }) {
  const { snak, locale } = props;
  return snak.property.id === 'schema:image' ? (
    <ArtworkStatementPreview statement={snak} locale={locale} candidate={candidate} />
  ) : (
    <ComparisonValue {...props} />
  );
}

function ConfirmationLabel({ lang, children }: LinkProps) {
  return <bdi lang={lang}>{children}</bdi>;
}

/** Keep the comparison's links there. Repeating them here would put each citation ahead of Confirm and Cancel. */
function ConfirmationStatement({
  summaryId,
  statement,
  related,
  names,
  locale,
  subject,
  documents,
  replacementRank,
  candidate = true,
  showEvidence = true,
}: EvidenceProps & {
  summaryId?: string;
  subject: string;
  documents: unknown;
  replacementRank?: 'normal' | 'preferred';
  candidate?: boolean;
  showEvidence?: boolean;
}) {
  const options = { locale: locale as never };
  const qualifiers = statement.qualifiers.filter((part) => !cropCaptionIncludes(statement, part.property.id));
  function value(snak: Snak & { id?: string }) {
    if (snak === statement && snak.property.id === 'schema:image')
      return (
        <ArtworkStatementPreview
          statement={statement}
          locale={locale}
          variant={showEvidence ? 'confirmation' : 'tile'}
          candidate={candidate}
        />
      );
    if (snak.property.data_type === 'url' && snak.value.type === 'value' && typeof snak.value.content === 'string')
      return <bdi dir="ltr">{snak.value.content}</bdi>;
    return (
      <CandidateValue
        snak={snak}
        related={related}
        locale={locale}
        {...(snak === statement ? { subject, documents } : {})}
        link={ConfirmationLabel}
      />
    );
  }
  function parts(items: readonly Snak[]) {
    return items.map((part, index) => {
      const label = pageText(names[part.property.id], locale);
      return (
        <div key={index} className="min-w-0">
          <bdi lang={label.lang} className="text-muted-foreground">
            {label.text || part.property.id}
          </bdi>{' '}
          {value(part)}
        </div>
      );
    });
  }
  return (
    <div className="min-w-0 space-y-1 border-s-2 border-primary/50 ps-3 text-sm [overflow-wrap:anywhere]">
      <div id={summaryId} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div
          className={
            statement.property.id === 'schema:image'
              ? 'w-full min-w-0 text-base font-medium'
              : 'min-w-0 text-base font-medium'
          }
        >
          {value(statement)}
        </div>
        <div>
          <span className="text-muted-foreground">
            {replacementRank
              ? m.rwreviewevidence_selection_rank({}, options)
              : m.rwreviewevidence_proposed_rank({}, options)}
          </span>{' '}
          <span className="font-medium">{ranks[replacementRank ?? statement.rank]({}, options)}</span>
        </div>
      </div>
      {showEvidence && (
        <dl className="grid min-w-0 gap-x-4 gap-y-1 sm:grid-cols-[fit-content(35%)_minmax(0,1fr)]">
          {qualifiers.length > 0 && (
            <div className="contents">
              <dt className="font-medium">{m.correction_qualifiers({}, options)}</dt>
              <dd>{parts(qualifiers)}</dd>
            </div>
          )}
          {statement.references.length ? (
            statement.references.map((reference, index) => (
              <div key={index} className="contents">
                <dt className="font-medium">
                  {m.correction_references({}, options)} {index + 1}
                </dt>
                <dd>{reference.parts.length ? parts(reference.parts) : m.facts_reuse_empty({}, options)}</dd>
              </div>
            ))
          ) : (
            <div className="contents">
              <dt className="font-medium">{m.correction_references({}, options)}</dt>
              <dd className="text-muted-foreground">{m.wikicandidate_uncited({}, options)}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

function StatementEvidence({
  statement,
  related,
  names,
  locale,
  selectionRank,
}: EvidenceProps & { selectionRank?: Candidate['rank'] }) {
  const options = { locale: locale as never };
  const qualifiers = statement.qualifiers.filter((part) => !cropCaptionIncludes(statement, part.property.id));
  return (
    <dl className="min-w-0 space-y-1 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap gap-x-2">
        <dt className="text-muted-foreground">
          {selectionRank === undefined ? m.candidate_rank({}, options) : m.rwreviewevidence_proposed_rank({}, options)}
        </dt>
        <dd>{ranks[statement.rank]({}, options)}</dd>
      </div>
      {selectionRank != null && (
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">{m.rwreviewevidence_selection_rank({}, options)}</dt>
          <dd>{ranks[selectionRank]({}, options)}</dd>
        </div>
      )}
      {(qualifiers.length > 0 || !statement.qualifiers.length) && (
        <div className={!qualifiers.length ? 'sr-only' : undefined}>
          <dt className="text-muted-foreground">{m.correction_qualifiers({}, options)}</dt>
          <dd>
            {qualifiers.length ? (
              <ul className="space-y-1 border-s-2 ps-3">
                {qualifiers.map((part, index) => {
                  const label = pageText(names[part.property.id], locale);
                  return (
                    <li key={index} className="min-w-0">
                      <bdi lang={label.lang ?? undefined}>{label.text || part.property.id}</bdi>{' '}
                      <CandidateValue snak={part} related={related} locale={locale} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              m.rwreviewevidence_no_qualifiers({}, options)
            )}
          </dd>
        </div>
      )}
    </dl>
  );
}

function StatementReferences({ statement, names, related, locale }: EvidenceProps) {
  return (
    <StatementReferenceGroups
      references={statement.references}
      locale={locale}
      label={(id) => pageText(names[id], locale)}
      value={(part) => (
        <WikiCitation snak={part} locale={locale}>
          <CandidateValue snak={part} related={related} locale={locale} />
        </WikiCitation>
      )}
    />
  );
}

function SuggestionEvidence({
  watches,
  item,
  read,
  locale,
  subject,
  documents,
  status,
}: {
  watches: WatchDestinations;
  item: Candidate;
  read: Extract<CandidateRead, { ok: true }>;
  locale: string;
  subject: string;
  documents: unknown;
  status: React.ReactNode;
}) {
  const related = (read.contextReview?.reading ?? read.public).related;
  const statement = statementEvidence(item.statement, watches);
  return (
    <>
      <ReviewValue
        candidate
        snak={statement}
        related={related}
        locale={locale}
        subject={subject}
        documents={documents}
      />
      {status}
      <StatementEvidence
        statement={statement}
        selectionRank={item.rank}
        related={related}
        names={read.names}
        locale={locale}
      />
      <CandidateProvenance candidate={item} read={read} locale={locale} watches={watches} />
    </>
  );
}

function CandidateProvenance({
  watches,
  candidate,
  read,
  locale,
  compact = false,
}: {
  watches: WatchDestinations;
  candidate: Candidate;
  read: Extract<CandidateRead, { ok: true }>;
  locale: string;
  compact?: boolean;
}) {
  const options = { locale: locale as never };
  const source = candidate.source;
  const records = candidateSourceRecords(read.public.subject);
  const label = (
    <>
      {m.candidate_source({}, options)}:{' '}
      {source && 'source' in source ? candidateProviderName(source.source) : m.candidate_editorial({}, options)}
    </>
  );
  const evidence = (
    <>
      {source && 'source' in source && (
        <details>
          <NativeDisclosureSummary className="min-h-7 cursor-pointer whitespace-normal [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:min-h-11 pointer-coarse:min-h-11">
            {m.candidate_provenance({}, options)}
          </NativeDisclosureSummary>
          <CandidateSourceIdentity source={source} locale={locale} />
        </details>
      )}
      <StatementReferences
        statement={statementEvidence(candidate.statement, watches)}
        names={read.names}
        related={read.public.related}
        locale={locale}
      />
      {records
        .filter((record) =>
          candidate.statement.references.some((reference) =>
            reference.parts.some((snak) => snak.value.type === 'value' && snak.value.content === record.url),
          ),
        )
        .map((record, index) => (
          <div key={index}>
            {record.url && webUrl(record.url) && !isWatchDestination(watches, record.url) ? (
              <a className="ui-touch-target underline" href={record.url} rel="noreferrer">
                {record.name}
              </a>
            ) : (
              record.name
            )}
            {record.attribution && <p>{record.attribution}</p>}
            {record.licence && (
              <p>
                {m.candidate_licence({}, options)}:{' '}
                {record.licence.url &&
                webUrl(record.licence.url) &&
                !isWatchDestination(watches, record.licence.url) ? (
                  <a className="ui-touch-target underline" href={record.licence.url} rel="noreferrer">
                    {record.licence.id}
                  </a>
                ) : (
                  record.licence.id
                )}
              </p>
            )}
          </div>
        ))}
    </>
  );
  return (
    <div className="min-w-0 space-y-1 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
      {compact && ((source && 'source' in source) || candidate.statement.references.length > 0) ? (
        <NativeDisclosure label={label}>{evidence}</NativeDisclosure>
      ) : (
        <>
          <p>{label}</p>
          {evidence}
        </>
      )}
    </div>
  );
}

/** Frozen uncertain attempts never pick up a later continuity token, slot or selection. */
function freezeCommand(command: CandidateCommand): CandidateCommand {
  if (command.slot) Object.freeze(command.slot);
  if (command.selection) {
    for (const entry of command.selection) Object.freeze(entry);
    Object.freeze(command.selection);
  }
  return Object.freeze(command);
}

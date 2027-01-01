import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useSparseNavigation, type SparseTurn } from '../../search/use-sparse-navigation';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { startTrail, type PageTrail } from '../../search/visited-pages';
import { LockKeyhole } from 'lucide-react';
import { useOperation } from '../../session/reader';
import { PageContent } from '../../shell/page-content';
import { voteDisplayScale } from '../question-contract';
import type { RecordAudience } from '../../library/record-audience';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type Ref } from 'react';
import { Link, useRouter, useRouterState } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { PageHeading } from '../../shell/page-heading';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import type { OwnVoteEntry, OwnVotesPage } from './types';
import { executeOwnVoteIntent, voteReadbackForIntent, type OwnVotesRead } from './actions';
import { useOwnVotesCurrentOrigin } from './current-origin';
import { OwnVotesDeparture, type OwnVotesDepartureControl, type OwnVotesDepartureRef } from './departure';
import { OwnVoteEditor, type OwnVoteFeedback } from './editor';
import { indexOwnVotes, removeOwnVote, replaceOwnVote, votePairKey, type VotePair } from './inventory';
import { createOwnVoteIntent, isAdmittedVoteAction, validOwnVoteUnits, type OwnVoteIntent } from './intent';
import type { OwnVoteReadback } from './readback';
import { copyReader, type CopyReader } from './review-copy';
import { ReviewCopyDialog } from './review-copy-dialog';
import { OwnVotesInspection } from './inspection';
import {
  useOwnVotesCoordinates,
  useOwnVotesPendingCoordinate,
  useOwnVotesReturn,
  useOwnVotesReturnReceipt,
  type OwnVotesCoordinateMove,
  type OwnVotesReturnOutcome,
} from './return';

type Execute = (input: { data: OwnVoteIntent }) => Promise<Awaited<ReturnType<typeof executeOwnVoteIntent>>>;
type Review = (input: { data: { intent: OwnVoteIntent; after: 'REVIEW' } }) => Promise<OwnVoteReadback>;

function matchesVoteObservation(entry: OwnVoteEntry, read: Extract<OwnVoteReadback, { kind: 'current' }>) {
  return (
    read.revision <= 2_147_483_647 &&
    validOwnVoteUnits(read.units, entry.question.scale) &&
    Number.isFinite(Date.parse(read.at)) &&
    (read.revision > entry.own.revision ||
      (read.revision === entry.own.revision &&
        read.units === entry.own.units &&
        read.audience === entry.own.audience &&
        Date.parse(read.at) === Date.parse(entry.own.at)))
  );
}

export function CurrentViewerOwnVotesPage({
  initial,
  audience,
  cursor,
  invalidAddress = false,
  responseVersion = 0,
}: {
  initial: OwnVotesRead;
  audience?: RecordAudience | undefined;
  cursor: string | null;
  invalidAddress?: boolean;
  responseVersion?: number;
}) {
  const router = useRouter({ warn: false });
  const personal = useOperation('rating.personal_directory');
  const historyKey = useRouterState({ select: (state) => state.location.state.key ?? '' });
  const locale = getLocale();
  const receipt = useOwnVotesReturnReceipt(historyKey, cursor, locale);
  const pendingCoordinate = useOwnVotesPendingCoordinate(cursor);
  const origin = useOwnVotesCurrentOrigin(
    initial,
    cursor,
    invalidAddress,
    !!receipt || pendingCoordinate,
    responseVersion,
    audience,
  );
  const coordinates = useOwnVotesCoordinates(origin.coordinateAuthority, origin.cursor);
  const confirmMovement = useRef<OwnVotesDepartureControl | null>(null);
  const sparseTurn = useMemo<SparseTurn>(() => ({}), [origin.coordinateAuthority]);
  const acceptRead = useCallback(
    (candidate: unknown) => {
      const pending = coordinates.pending;
      if (
        !pending ||
        pending.authorityKey !== origin.coordinateAuthority ||
        pending.cursor !== origin.cursor ||
        !origin.isPageResult(candidate)
      )
        return;
      if (candidate.state === 'ready') coordinates.admit(origin.cursor);
      else if (candidate.state === 'unavailable') coordinates.fail(pending.id);
      else if (candidate.state === 'invalid-cursor' || candidate.state === 'denied' || candidate.state === 'signed-out')
        coordinates.cancel(pending.id);
    },
    [coordinates, origin],
  );
  const refresh = useCallback(async () => {
    if (receipt) {
      const routeRead = origin.admitRouteResponse(initial, receipt.owner.responseVersion);
      if (routeRead) return routeRead;
    }
    const result = await origin.refresh();
    if (result && typeof result === 'object' && 'data' in result) acceptRead(result.data);
    return result;
  }, [receipt, origin, initial, acceptRead]);
  const staged = coordinates.pending;
  useEffect(() => {
    if (!staged || staged.authorityKey !== origin.coordinateAuthority || staged.cursor !== origin.cursor) return;
    const routeRead = origin.admitRouteResponse(initial, staged.responseVersion);
    if (routeRead) {
      void routeRead.then((result) => {
        if (result && typeof result === 'object' && 'data' in result) acceptRead(result.data);
      });
    }
  }, [staged, origin, initial, acceptRead]);
  useEffect(() => {
    if (staged && staged.authorityKey !== origin.coordinateAuthority) coordinates.retire();
    else if (origin.state === 'denied' || origin.state === 'signed-out') coordinates.retire();
  }, [staged, origin, coordinates]);
  useEffect(() => {
    if (!staged && (origin.state === 'ready' || origin.state === 'invalid-cursor') && origin.isCurrent())
      coordinates.admit(origin.cursor);
  }, [staged, origin, coordinates]);
  const move = useCallback(
    async (destination: OwnVotesCoordinateMove) => {
      const sourceAuthority = origin.coordinateAuthority;
      const sourceCursor = origin.cursor;
      const sourceResponse = origin.responseIdentity();
      const sourceView = origin.viewKey;
      if (!origin.isCurrent()) return;
      const id = coordinates.stage(responseVersion, destination);
      if (!id) return;
      const allowed = await confirmMovement.current!.confirm();
      if (
        !allowed ||
        !origin.isCurrent() ||
        origin.coordinateAuthority !== sourceAuthority ||
        origin.cursor !== sourceCursor ||
        origin.responseIdentity() !== sourceResponse ||
        origin.viewKey !== sourceView
      ) {
        coordinates.cancel(id);
        return;
      }
      confirmMovement.current!.allowNavigation();
      try {
        await router.navigate({
          to: '/library/ratings',
          replace: !!destination.replaceEmpty,
          search: {
            ...(audience ? { audience } : {}),
            ...(destination.cursor === null ? {} : { cursor: destination.cursor }),
          },
        });
        const location = router.state.location;
        const search = location.search as Record<string, unknown>;
        const navigatedCursor = typeof search.cursor === 'string' ? search.cursor : null;
        if (
          location.pathname.replace(/^\/(?:en|zh-Hant|zh-Hans|ja|ko|de|fr|es)(?=\/|$)/, '') !== '/library/ratings' ||
          navigatedCursor !== destination.cursor
        )
          coordinates.cancel(id);
      } finally {
        confirmMovement.current?.clearNavigation();
      }
    },
    [origin, coordinates, responseVersion, router, audience],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const [returnResult, setReturnResult] = useState<{
    outcome: OwnVotesReturnOutcome;
    index: Map<string, OwnVoteEntry>;
    page: OwnVotesPage;
    responseIdentity: string;
  } | null>(null);
  const returnVisit = useOwnVotesReturn({
    visitKey: origin.viewKey,
    cursor: origin.cursor,
    locale: origin.locale,
    owner: () => origin.captureReturnOwner(receipt?.owner.responseVersion ?? -1),
    isCurrent: origin.isCurrent,
    refresh,
    receipt,
    onResolved: (outcome, index, page) => {
      setReturnResult({ outcome, index, page, responseIdentity: origin.responseIdentity() });
    },
    onFocus: (outcome) => {
      if (outcome.kind === 'found') {
        const row = Array.from(document.querySelectorAll<HTMLElement>('[data-own-vote-target]')).find(
          (candidate) =>
            candidate.dataset.ownVoteTarget === outcome.pair.targetId &&
            candidate.dataset.ownVoteQuestion === outcome.pair.questionId,
        );
        row?.querySelector<HTMLButtonElement>('button[aria-pressed]')?.focus();
      } else heading.current?.focus();
    },
  });
  const state = pendingCoordinate
    ? 'preparing'
    : returnVisit.pending
      ? returnVisit.failed
        ? 'unavailable'
        : 'preparing'
      : origin.state;
  const page = pendingCoordinate || returnVisit.pending ? null : origin.page;
  const admittedReturn =
    returnResult?.responseIdentity === origin.responseIdentity() && returnResult.page === page ? returnResult : null;
  return (
    <OwnVotesWorkspace
      key={origin.viewKey}
      personal={personal && !!origin.subject}
      state={state}
      audience={audience}
      page={page}
      cursor={origin.cursor}
      locale={origin.locale}
      isCurrent={origin.isCurrent}
      failedCheck={origin.failedCheck}
      retrying={origin.retrying}
      onRefresh={origin.failedCheck ? origin.retryCheck : returnVisit.refresh}
      onUpdatePage={origin.updatePage}
      headingRef={heading}
      {...(origin.subject && { readCopy: copyReader(origin.subject, origin.locale, audience) })}
      execute={executeOwnVoteIntent}
      review={({ data }) => voteReadbackForIntent(data.intent, data.after)}
      returnPending={returnVisit.pending && !returnVisit.failed}
      returnOutcome={admittedReturn?.outcome ?? null}
      {...(admittedReturn ? { returnIndex: admittedReturn.index } : {})}
      onDeparturePair={returnVisit.inspect}
      {...(origin.isCurrent() ? { onNavigate: (destination: OwnVotesCoordinateMove) => void move(destination) } : {})}
      trail={coordinates.trail}
      sparseTurn={sparseTurn}
      firstAvailable={cursor !== null || invalidAddress}
      confirmMovement={confirmMovement}
    />
  );
}

const windowLink =
  'inline-flex ui-touch-target min-h-9 max-w-full items-center text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2';

/** The page state and interaction owner. Stories inject the same command/readback boundary. */
export function OwnVotesWorkspace({
  state,
  audience,
  readCopy,
  embedded = false,
  personal = false,
  page,
  cursor,
  locale,
  isCurrent,
  onRefresh,
  failedCheck,
  retrying = false,
  onUpdatePage,
  headingRef,
  execute,
  review,
  returnPending = false,
  returnOutcome = null,
  returnIndex,
  onDeparturePair,
  onNavigate,
  sparseTurn,
  trail = startTrail(cursor ?? undefined),
  firstAvailable = cursor !== null,
  confirmMovement,
}: {
  state: OwnVotesRead['state'];
  audience?: RecordAudience | undefined;
  readCopy?: CopyReader;
  embedded?: boolean;
  personal?: boolean;
  page: OwnVotesPage | null;
  cursor: string | null;
  locale: string;
  isCurrent: () => boolean;
  onRefresh: () => Promise<unknown>;
  failedCheck?: 'session' | 'access' | null;
  retrying?: boolean;
  onUpdatePage: (update: (page: OwnVotesPage) => OwnVotesPage) => void;
  headingRef: Ref<HTMLHeadingElement>;
  execute: Execute;
  review: Review;
  returnPending?: boolean;
  returnOutcome?: OwnVotesReturnOutcome | null;
  returnIndex?: Map<string, OwnVoteEntry>;
  onDeparturePair?: (pair: VotePair | null) => void;
  onNavigate?: (move: OwnVotesCoordinateMove) => void;
  trail?: PageTrail;
  sparseTurn?: SparseTurn;
  firstAvailable?: boolean;
  confirmMovement?: OwnVotesDepartureRef | undefined;
}) {
  const [selectedPair, setSelectedPair] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftAudience, setDraftAudience] = useState<RecordAudience>('private');
  const [intent, setIntent] = useState<OwnVoteIntent | null>(null);
  const intentRef = useRef<OwnVoteIntent | null>(null);
  const [feedback, setFeedback] = useState<OwnVoteFeedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [retired, setRetired] = useState(false);
  const attempt = useRef(0);
  const selection = useRef<{ entry: OwnVoteEntry; active: boolean } | null>(null);
  const workspace = useRef<HTMLElement>(null);
  const removalStatus = useRef<HTMLParagraphElement>(null);
  const focusBeforeRemoval = useRef<Element | null>(null);
  const selectionDeparture = useRef<OwnVotesDepartureControl | null>(null);
  const departure = confirmMovement ?? selectionDeparture;
  const movementOwner = useMemo(() => ({}), [state, page, returnIndex, cursor, locale]);
  const movement = useRef<{
    owner: object;
    pending: { entry: OwnVoteEntry; observation: typeof selection.current } | null;
  }>({ owner: movementOwner, pending: null });
  if (movement.current.owner !== movementOwner) movement.current = { owner: movementOwner, pending: null };
  useEffect(
    () => () => {
      if (selection.current) selection.current.active = false;
      movement.current.pending = null;
      attempt.current += 1;
    },
    [],
  );
  const index = useMemo(() => {
    if (page && returnIndex) return returnIndex;
    if (!page) return new Map<string, OwnVoteEntry>();
    try {
      return indexOwnVotes(page);
    } catch {
      return new Map<string, OwnVoteEntry>();
    }
  }, [page, returnIndex]);
  const indexedPageValid = !page || index.size === page.votes.length;
  const activeEntry = selectedPair ? (index.get(selectedPair) ?? null) : null;
  useEffect(() => {
    if (selectedPair && selection.current?.active)
      workspace.current
        ?.querySelector<HTMLButtonElement>('[data-selected="true"] button[aria-pressed="true"]')
        ?.focus();
  }, [selectedPair]);
  useLayoutEffect(() => {
    const status = removalStatus.current;
    const before = focusBeforeRemoval.current;
    focusBeforeRemoval.current = null;
    if (!status || !before || !isCurrent()) return;
    const current = status.ownerDocument.activeElement;
    if (current === before || current === status.ownerDocument.body) status.focus({ preventScroll: true });
  }, [feedback, isCurrent]);
  const visibleState = retired ? 'preparing' : state;
  const visiblePage = retired ? null : page;
  // A new action observation requires a new explicit selection. Local readback retains the actions object.
  if (selectedPair && (state !== 'ready' || !activeEntry || selection.current?.entry.actions !== activeEntry.actions)) {
    if (selection.current) selection.current.active = false;
    selection.current = null;
    setSelectedPair(null);
    setEditing(false);
    setDraft('');
    setFeedback(null);
    clearIntent();
  }
  const observation = selection.current;
  const unresolved = feedback?.kind === 'uncertain';
  const conflict = feedback?.kind === 'conflict';
  const draftUnits =
    activeEntry && draft !== '' ? voteDisplayScale(activeEntry.question).units(Number(draft)) : Number.NaN;
  const dirty =
    !!activeEntry && editing && (draftUnits !== activeEntry.own.units || draftAudience !== activeEntry.own.audience);
  const locked = busy || unresolved;
  const presentationCurrent = () => !retired && isCurrent();
  const selectedCurrent = () =>
    presentationCurrent() &&
    observation?.active === true &&
    !!activeEntry &&
    (!intent ||
      (intent.pair === votePairKey(activeEntry) &&
        intent.path === `/v1/subjects/${activeEntry.targetId}/ratings/${activeEntry.questionId}/vote`));

  function clearIntent() {
    attempt.current += 1;
    intentRef.current = null;
    setIntent(null);
    setBusy(false);
  }

  function retire() {
    if (!isCurrent()) return;
    if (selection.current) selection.current.active = false;
    movement.current.pending = null;
    attempt.current += 1;
    intentRef.current = null;
    setRetired(true);
    setSelectedPair(null);
    setEditing(false);
    setDraft('');
    setIntent(null);
    setFeedback(null);
    setBusy(false);
  }

  async function select(entry: OwnVoteEntry) {
    const pair = votePairKey(entry);
    if (!presentationCurrent() || locked || pair === selectedPair || movement.current.pending) return;
    const pending = { entry, observation: selection.current };
    movement.current.pending = pending;
    const allowed = await departure.current!.confirm({
      kind: 'selection',
      returnFocus:
        workspace.current?.querySelector<HTMLElement>(
          '[data-slot="own-vote-editor"] input, [data-slot="own-vote-editor"] button',
        ) ?? null,
    });
    if (movement.current.pending !== pending) return;
    movement.current.pending = null;
    if (
      !allowed ||
      !presentationCurrent() ||
      movement.current.owner !== movementOwner ||
      selection.current !== pending.observation ||
      pending.observation?.active === false ||
      index.get(pair) !== pending.entry
    )
      return;
    if (selection.current) selection.current.active = false;
    selection.current = { entry: pending.entry, active: true };
    attempt.current += 1;
    intentRef.current = null;
    setIntent(null);
    setFeedback(null);
    setEditing(false);
    setDraft('');
    setSelectedPair(pair);
    onDeparturePair?.(pending.entry);
  }

  function selectedFocus(trigger?: HTMLElement) {
    const focused = workspace.current?.ownerDocument.activeElement;
    const row = workspace.current?.querySelector('[data-selected="true"]');
    return focused && (focused === trigger || row?.contains(focused)) ? focused : null;
  }

  function replaceFromReadback(readback: Extract<OwnVoteReadback, { kind: 'current' }>, active: OwnVoteIntent) {
    onUpdatePage((current) => {
      const entry = current.votes.find((row) => votePairKey(row) === active.pair);
      if (!entry) return current;
      return replaceOwnVote(current, { ...entry, own: readback });
    });
  }

  function removeAfterObservation(active: OwnVoteIntent, beforeRemoval?: Element | null, message?: OwnVoteFeedback) {
    const document = workspace.current?.ownerDocument;
    const focused = document?.activeElement;
    // The row and its controls are about to disappear. Leave a different live focus alone.
    if (selectedFocus() || (beforeRemoval && (focused === beforeRemoval || focused === document?.body)))
      focusBeforeRemoval.current = focused ?? null;
    onUpdatePage((current) => removeOwnVote(current, active));
    if (selection.current) selection.current.active = false;
    selection.current = null;
    setSelectedPair(null);
    setEditing(false);
    setDraft('');
    setFeedback(message ?? { kind: active.method === 'DELETE' ? 'cleared' : 'review-missing' });
    clearIntent();
  }

  async function send(active: OwnVoteIntent, beforeRemoval?: Element | null) {
    if (
      !selectedCurrent() ||
      !activeEntry ||
      intentRef.current !== active ||
      busy ||
      !isAdmittedVoteAction(activeEntry, activeEntry.actions, active.method) ||
      !isAdmittedVoteAction(activeEntry, activeEntry.actions, 'GET')
    )
      return;
    const currentAttempt = ++attempt.current;
    const ownsResult = () => selectedCurrent() && attempt.current === currentAttempt && intentRef.current === active;
    setBusy(true);
    if (!unresolved) setFeedback({ kind: active.method === 'PUT' ? 'saving' : 'clearing' });
    try {
      const result = await execute({ data: active });
      if (!ownsResult()) return;
      setBusy(false);
      if (result.kind === 'acknowledged') {
        const readback = result.readback;
        if (readback.kind === 'current' && matchesVoteObservation(activeEntry, readback)) {
          const matchesChange =
            active.method === 'PUT' &&
            active.body &&
            readback.units === active.body.units &&
            readback.audience === active.body.audience;
          if (audience && readback.audience !== audience) {
            removeAfterObservation(
              active,
              beforeRemoval,
              matchesChange
                ? { kind: 'saved' }
                : { kind: 'review-current', value: voteDisplayScale(activeEntry.question).value(readback.units) },
            );
            return;
          }
          replaceFromReadback(readback, active);
          if (matchesChange) {
            // Only a directly confirmed, adjacent revision has an unambiguous previous answer.
            setFeedback(
              !unresolved && readback.revision === activeEntry.own.revision + 1
                ? { kind: 'saved', previous: { units: activeEntry.own.units, audience: activeEntry.own.audience } }
                : { kind: 'saved' },
            );
            setEditing(false);
            setDraft('');
          } else {
            setFeedback({
              kind: 'review-current',
              value: voteDisplayScale(activeEntry.question).value(readback.units),
            });
          }
          clearIntent();
          return;
        }
        if (readback.kind === 'missing' || (readback.kind === 'cleared' && active.method === 'DELETE')) {
          removeAfterObservation(active, beforeRemoval);
          return;
        }
        setFeedback({ kind: 'readback-unavailable' });
        return;
      }
      if (result.kind === 'conflict' && !unresolved) {
        // Observe only the exact pair. Saving this draft or clearing the newer answer requires a new decision.
        setFeedback({ kind: 'conflict' });
        return;
      }
      if (result.kind === 'rejected') {
        clearIntent();
        setEditing(active.method === 'PUT');
        setFeedback({ kind: 'rejected' });
        return;
      }
      setFeedback({ kind: 'uncertain', body: active.body, reading: { kind: 'idle' } });
    } catch {
      if (!ownsResult()) return;
      setBusy(false);
      setFeedback({ kind: 'uncertain', body: active.body, reading: { kind: 'idle' } });
    }
  }

  function startIntent(method: 'PUT' | 'DELETE', units?: number, clearTrigger?: HTMLElement) {
    if (!activeEntry || !selectedCurrent() || locked || conflict || !originPageContains(activeEntry)) return;
    try {
      const next = createOwnVoteIntent(page!.viewer.accountId, activeEntry, method, units, undefined, draftAudience);
      intentRef.current = next;
      setIntent(next);
      void send(next, selectedFocus(clearTrigger));
    } catch {
      setFeedback({ kind: 'rejected' });
    }
  }

  function originPageContains(entry: OwnVoteEntry) {
    return !!page && index.get(votePairKey(entry)) === entry;
  }

  async function reviewOriginal() {
    const active = intentRef.current;
    if (
      !active ||
      !selectedCurrent() ||
      !activeEntry ||
      busy ||
      !isAdmittedVoteAction(activeEntry, activeEntry.actions, 'GET')
    )
      return;
    const currentAttempt = ++attempt.current;
    const ownsResult = () => selectedCurrent() && attempt.current === currentAttempt && intentRef.current === active;
    const beforeRemoval = selectedFocus();
    setBusy(true);
    if (!conflict) setFeedback(unresolved ? { ...feedback, reading: { kind: 'loading' } } : { kind: 'reviewing' });
    const failed = () => {
      if (conflict) setFeedback({ kind: 'conflict', failed: true });
      else
        setFeedback(unresolved ? { ...feedback, reading: { kind: 'unavailable' } } : { kind: 'readback-unavailable' });
    };
    try {
      const result = await review({ data: { intent: active, after: 'REVIEW' } });
      if (!ownsResult()) return;
      setBusy(false);
      if (result.kind === 'current' && matchesVoteObservation(activeEntry, result)) {
        // Retain the unresolved intent until its replay settles, even if the current row moved to another tab.
        if (audience && result.audience !== audience) {
          if (conflict && active.method === 'PUT') {
            // Keep the unsaved edit visible until dismissed. Do not retarget it across audience tabs.
            setFeedback({ kind: 'conflict', departed: { units: result.units, audience: result.audience } });
            return;
          }
          if (!unresolved) {
            removeAfterObservation(active, beforeRemoval, {
              kind: 'review-current',
              refused: conflict,
              value: voteDisplayScale(activeEntry.question).value(result.units),
            });
            return;
          }
        } else replaceFromReadback(result, active);
        if (!unresolved) {
          setFeedback({
            kind: 'review-current',
            refused: conflict,
            value: voteDisplayScale(activeEntry.question).value(result.units),
          });
          clearIntent();
        } else {
          setFeedback({ ...feedback, reading: { kind: 'ready', units: result.units, audience: result.audience } });
        }
        return;
      }
      if (result.kind === 'missing' || result.kind === 'cleared') {
        if (unresolved) setFeedback({ ...feedback, reading: { kind: 'ready', units: null } });
        else if (conflict && active.method === 'PUT') setFeedback({ kind: 'conflict', departed: null });
        else
          removeAfterObservation(
            active,
            beforeRemoval,
            conflict ? { kind: 'review-missing', refused: true } : undefined,
          );
        return;
      }
      failed();
    } catch {
      if (!ownsResult()) return;
      setBusy(false);
      failed();
    }
  }

  useVisibleRead(
    intent,
    feedback?.kind === 'conflict' && feedback.departed === undefined && !feedback.failed && !busy ? 75 : null,
    () => {
      if (intent && intentRef.current === intent) void reviewOriginal();
    },
  );

  const removalMessage =
    !selectedPair && feedback?.kind === 'saved'
      ? m.library_my_ratings_saved()
      : !selectedPair && feedback?.kind === 'review-current'
        ? m.library_my_ratings_review_current({ value: new Intl.NumberFormat(locale).format(feedback.value) })
        : feedback?.kind === 'cleared'
          ? m.library_my_ratings_cleared()
          : feedback?.kind === 'review-missing'
            ? m.library_my_ratings_review_missing()
            : null;
  const sparse = useSparseNavigation({
    turn: sparseTurn,
    cursor,
    next:
      visibleState === 'ready' &&
      visiblePage &&
      !visiblePage.votes.length &&
      !locked &&
      !feedback &&
      !returnOutcome &&
      !returnPending &&
      onNavigate
        ? visiblePage.next
        : null,
    prior: trail.prior,
    replace: (next) => {
      if (presentationCurrent()) onNavigate?.({ kind: 'continue', cursor: next, replaceEmpty: true });
    },
  });
  const message = (() => {
    if (!indexedPageValid) return m.library_my_ratings_unavailable();
    switch (visibleState) {
      case 'signed-out':
        return m.library_my_ratings_signed_out();
      case 'denied':
        return m.library_my_ratings_denied();
      case 'preparing':
        return returnPending ? m.library_my_ratings_return_refreshing() : m.library_my_ratings_preparing();
      case 'unavailable':
        if (failedCheck === 'session') return m.session_check_unavailable();
        if (failedCheck === 'access') return m.library_my_ratings_access_unavailable();
        return m.library_my_ratings_unavailable();
      case 'invalid-cursor':
        return m.library_my_ratings_invalid_cursor();
      case 'ready':
        return null;
    }
  })();
  const navigateLink = (event: MouseEvent<HTMLAnchorElement>, destination: OwnVotesCoordinateMove) => {
    if (!onNavigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(destination);
  };

  const audienceSearch = audience ? { audience } : {};
  const previousCursor = trail.prior.at(-1) ?? null;
  const pageHref = (cursor?: string) => {
    const query = new URLSearchParams();
    if (audience) query.set('audience', audience);
    if (cursor !== undefined) query.set('cursor', cursor);
    return localizeHref('/library/ratings' + (query.size ? '?' + query : ''));
  };
  const Region = embedded ? 'section' : PageContent;
  return (
    <Region
      ref={workspace}
      className={
        embedded
          ? 'min-w-0 space-y-5 [overflow-wrap:anywhere]'
          : 'mx-auto min-w-0 w-full max-w-4xl space-y-5 px-4 py-6 [overflow-wrap:anywhere]'
      }
    >
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PageHeading ref={headingRef} tabIndex={-1}>
            {m.library_my_ratings_heading()}
          </PageHeading>
          {readCopy && visibleState === 'ready' && visiblePage && indexedPageValid && !locked && (
            <ReviewCopyDialog locale={locale} audience={audience} read={readCopy} current={presentationCurrent} />
          )}
        </div>
      )}
      {personal && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 className="font-medium">{m.rating_personal_shared()}</h2>
          <Link to="/library/ratings/questions" className={windowLink}>
            <LockKeyhole aria-hidden className="me-2 size-4 shrink-0" />
            {m.rating_personal_title()} · {m.rating_personal_only()}
          </Link>
        </div>
      )}
      {!embedded && (
        <nav aria-label={m.rating_visibility()} className="flex flex-wrap gap-1">
          {([undefined, 'public', 'private'] as const).map((filter) => (
            <Link
              key={filter ?? 'all'}
              className={buttonVariants({
                variant: filter === audience ? 'secondary' : 'ghost',
                className: 'ui-control',
              })}
              to="/library/ratings"
              search={filter ? { audience: filter } : {}}
              aria-current={filter === audience ? 'page' : undefined}
            >
              {filter === 'public'
                ? m.library_visibility_public()
                : filter === 'private'
                  ? m.library_visibility_private()
                  : m.library_state_all()}
            </Link>
          ))}
        </nav>
      )}
      {message ? (
        <section
          className="space-y-3"
          role={visibleState === 'unavailable' || visibleState === 'invalid-cursor' ? 'alert' : 'status'}
        >
          <p>{message}</p>
          {visibleState === 'unavailable' ? (
            <Button className="ui-control" disabled={retrying} aria-busy={retrying} onClick={() => void onRefresh()}>
              {failedCheck ? m.subject_view_retry() : m.library_my_ratings_retry_page()}
            </Button>
          ) : null}
          {visibleState === 'invalid-cursor' && firstAvailable ? (
            <Link
              className={windowLink}
              to="/library/ratings"
              search={audienceSearch}
              onClick={(event: MouseEvent<HTMLAnchorElement>) => navigateLink(event, { kind: 'first', cursor: null })}
            >
              {m.library_my_ratings_first()}
            </Link>
          ) : null}
        </section>
      ) : null}

      {visibleState === 'ready' && visiblePage && indexedPageValid ? (
        <>
          {returnOutcome ? (
            <p role="status" data-own-vote-return-status>
              {returnOutcome.kind === 'found'
                ? m.library_my_ratings_return_found()
                : returnOutcome.kind === 'missing'
                  ? m.library_my_ratings_return_missing()
                  : m.library_my_ratings_return_refreshed()}
            </p>
          ) : null}
          {visiblePage.votes.length === 0 ? (
            removalMessage ? null : (
              <p role="status">
                {sparse.pending
                  ? m.library_my_ratings_preparing()
                  : sparse.cycle
                    ? m.library_my_ratings_invalid_cursor()
                    : visiblePage.next
                      ? m.library_my_ratings_sparse()
                      : m.library_my_ratings_empty()}
              </p>
            )
          ) : (
            <OwnVotesInspection
              entries={visiblePage.votes}
              locale={locale}
              selectedPair={selectedPair}
              disabled={locked}
              onSelect={select}
              onVisit={(entry) => onDeparturePair?.(entry)}
              selectedEditor={(references, describedBy) =>
                activeEntry && selectedCurrent() ? (
                  <OwnVoteEditor
                    key={votePairKey(activeEntry)}
                    entry={activeEntry}
                    references={references}
                    describedBy={describedBy}
                    locale={locale}
                    editing={editing}
                    dirty={dirty}
                    draft={draft}
                    audience={draftAudience}
                    onAudience={setDraftAudience}
                    locked={locked}
                    busy={busy}
                    feedback={feedback}
                    canRetry={
                      unresolved && !!intent && isAdmittedVoteAction(activeEntry, activeEntry.actions, intent.method)
                    }
                    onEdit={(answer) => {
                      setDraft(String(voteDisplayScale(activeEntry.question).value(answer.units)));
                      setDraftAudience(answer.audience);
                      setEditing(true);
                      if (feedback?.kind !== 'saved') setFeedback(null);
                    }}
                    onDraft={setDraft}
                    onSave={() => startIntent('PUT', draftUnits)}
                    onCancel={() => {
                      if (
                        feedback?.kind === 'conflict' &&
                        feedback.departed !== undefined &&
                        intent?.method === 'PUT'
                      ) {
                        if (selectedCurrent())
                          removeAfterObservation(
                            intent,
                            selectedFocus(),
                            feedback.departed
                              ? {
                                  kind: 'review-current',
                                  refused: true,
                                  value: voteDisplayScale(activeEntry.question).value(feedback.departed.units),
                                }
                              : { kind: 'review-missing', refused: true },
                          );
                        return;
                      }
                      setEditing(false);
                      setDraft('');
                      if (feedback?.kind !== 'saved') setFeedback(null);
                    }}
                    onClear={(trigger) => startIntent('DELETE', undefined, trigger)}
                    onRetry={() => {
                      const active = intentRef.current;
                      if (active && unresolved) void send(active, selectedFocus());
                    }}
                    onReview={() => void reviewOriginal()}
                  />
                ) : null
              }
            />
          )}
          {removalMessage ? (
            <p ref={removalStatus} role="status" tabIndex={-1}>
              {(feedback?.kind === 'review-missing' || feedback?.kind === 'review-current') && feedback.refused && (
                <>{m.rating_conflict_notice()} </>
              )}
              {removalMessage}
            </p>
          ) : null}
          {feedback?.kind === 'rejected' ? (
            <Button className="ui-control" variant="outline" onClick={() => void onRefresh()}>
              {m.library_my_ratings_retry_page()}
            </Button>
          ) : null}
          {sparse.cycle && cursor && trail.page === 1 && (
            <Button variant="outline" onClick={() => onNavigate?.({ kind: 'first', cursor: null })}>
              {m.library_my_ratings_first()}
            </Button>
          )}
          {trail.page !== null ? (
            <VisitedPageNavigation
              current={cursor ?? undefined}
              offered={sparse.cycle || sparse.pending ? null : visiblePage.next}
              section={m.library_my_ratings_heading()}
              locale={locale}
              trail={trail}
              href={pageHref}
              onMove={(_activation, cursor, move) => {
                if (!presentationCurrent()) return;
                if (!onNavigate) return false;
                onNavigate({ kind: move === 'next' ? 'continue' : move, cursor: cursor ?? null });
              }}
            />
          ) : (
            <nav
              className="flex flex-wrap items-center gap-x-5 gap-y-2 empty:hidden"
              aria-label={m.library_my_ratings_heading()}
            >
              {cursor !== null ? (
                <Link
                  className={windowLink}
                  to="/library/ratings"
                  search={audienceSearch}
                  onClick={(event: MouseEvent<HTMLAnchorElement>) =>
                    navigateLink(event, { kind: 'first', cursor: null })
                  }
                >
                  {m.library_my_ratings_first()}
                </Link>
              ) : null}
              {trail.prior.length > 0 ? (
                <Link
                  className={windowLink}
                  to="/library/ratings"
                  search={previousCursor === null ? audienceSearch : { ...audienceSearch, cursor: previousCursor }}
                  onClick={(event: MouseEvent<HTMLAnchorElement>) =>
                    navigateLink(event, { kind: 'previous', cursor: previousCursor })
                  }
                >
                  {m.library_my_ratings_previous()}
                </Link>
              ) : null}
              {visiblePage.next && !sparse.cycle && !sparse.pending ? (
                <Link
                  className={windowLink}
                  to="/library/ratings"
                  search={{ ...audienceSearch, cursor: visiblePage.next }}
                  onClick={(event: MouseEvent<HTMLAnchorElement>) =>
                    navigateLink(event, { kind: 'continue', cursor: visiblePage.next! })
                  }
                >
                  {m.library_my_ratings_continue()}
                </Link>
              ) : null}
            </nav>
          )}
          {visiblePage.votes.length && (cursor !== null || visiblePage.next) ? (
            <p className="text-xs text-muted-foreground">{m.library_my_ratings_page_order()}</p>
          ) : null}
        </>
      ) : null}
      <OwnVotesDeparture
        owner={movementOwner}
        dirty={dirty}
        locked={locked}
        isCurrent={presentationCurrent}
        onLeave={retire}
        confirmMovement={departure}
      />
    </Region>
  );
}

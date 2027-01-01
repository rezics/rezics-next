import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Check, Clock3, RefreshCw } from 'lucide-react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { QueryClientContext } from '@tanstack/react-query';
import { readWithin } from '../kernel/read-deadline';
import { createPrivateReaderLifetime, type PrivateReaderNavigation } from './private-reader-lifetime';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { csrfHeaders } from '../session/browser-state';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { appealDecision, type AppealSubmission, type DecisionAppealReadback } from './appeal';
import { createDecisionAppealIntent, type DecisionAppealIntent } from './command-intent';
import { useSession } from '../session/query';
import {
  decisionReadFailure,
  decisionReadKey,
  prepareDecisionRead,
  sameDecision,
  sameDecisionObservation,
  type DecisionIdentity,
  type DecisionReadState,
} from './decision-read-model';
import { type DecisionPage, readDecisionPage } from './decision-read';
import { RevisionScope } from './revision-scope';
import { isReporterStatusId } from './reporter-status-model';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { threadLocation } from '../threads/thread-href';
import { ModerationReference, moderationControl, moderationLink } from './presentation';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { privateReaderHeaders, samePrivateReader } from './private-reader-origin';
import { OwnAppealStatusControl } from './own-appeal-status-control';

export { decisionReadFailure };

function relativeTime(instant: string, now: number, locale: string) {
  const delta = Date.parse(instant) - now;
  const units = [
    ['year', 365 * 24 * 60 * 60 * 1000],
    ['month', 30 * 24 * 60 * 60 * 1000],
    ['day', 24 * 60 * 60 * 1000],
    ['hour', 60 * 60 * 1000],
    ['minute', 60 * 1000],
  ] as const;
  for (const [unit, size] of units) {
    if (Math.abs(delta) >= size || unit === 'minute')
      return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(Math.round(delta / size), unit);
  }
  return '';
}

export function DecisionTime({
  instant,
  now,
  locale = getLocale(),
}: {
  instant: string;
  now: number;
  locale?: string;
}) {
  const date = new Date(instant);
  return (
    <time dateTime={instant}>
      {new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(date)}
      {date.getTime() > now && <span className="text-muted-foreground"> ({relativeTime(instant, now, locale)})</span>}
    </time>
  );
}

export type DecisionAppealAction = (input: DecisionAppealIntent) => Promise<AppealSubmission>;
export type DecisionPageProps = {
  page: DecisionPage;
  now?: number;
  onAppeal?: DecisionAppealAction;
  onRefresh?: (id: string) => Promise<DecisionPage>;
  navigation?: PrivateReaderNavigation;
  isCurrent?: () => boolean;
  canCommand?: () => boolean;
  accepts?: (page: DecisionPage) => Promise<boolean>;
};
const sendAppeal: DecisionAppealAction = ({ credentials, ...data }) =>
  readWithin(() => appealDecision({ data, headers: credentials }), undefined, 15_000);
const refreshDecision = (id: string, origin?: DecisionPage['readerOrigin'], isCurrent?: () => boolean) =>
  readWithin(
    async (signal) => {
      const headers = origin ? await privateReaderHeaders(origin, `decision:${id}`) : {};
      signal.throwIfAborted();
      if (isCurrent && !isCurrent()) throw new Error('Decision visit ended');
      return readDecisionPage({ data: { id }, headers, signal });
    },
    undefined,
    10_000,
  );
const receiptDelays = [1_500, 3_000, 6_000];
type Feedback = 'conflict' | 'uncertain' | 'invalid' | 'refused';

/** No private content or native problem details appear in a loading/failed current read. */
export function DecisionReadStatus({
  state,
  onRetry,
  busy = false,
}: {
  state: DecisionReadState;
  onRetry?: () => void;
  busy?: boolean;
}) {
  return (
    <article className="mx-auto w-full max-w-4xl space-y-5 py-4" aria-labelledby="decision-read-heading">
      <a href={localizeHref('/inbox')} className={moderationLink}>
        <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
        {m.decision_back()}
      </a>
      <h1 id="decision-read-heading" className="font-display text-3xl font-semibold">
        {m.decision_heading()}
      </h1>
      <p role={state === 'loading' ? 'status' : 'alert'} aria-busy={state === 'loading' || busy}>
        {state === 'loading'
          ? m.moderation_decision_read_loading()
          : state === 'closed'
            ? m.moderation_decision_read_closed()
            : state === 'platform-closed'
              ? m.moderation_decision_read_platform_closed()
              : m.moderation_decision_read_unavailable()}
      </p>
      {state !== 'loading' && state !== 'platform-closed' && onRetry ? (
        <Button variant="outline" className={moderationControl} disabled={busy} onClick={onRetry}>
          {m.moderation_decision_read_retry()}
        </Button>
      ) : null}
    </article>
  );
}

/** Existing explicitly injected fixture pairs do not acquire browser production authority. */
export function DecisionPageView(props: DecisionPageProps) {
  return (
    <AuthoringDepartureBoundary
      sessionBound={false}
      navigationMessages={{
        title: m.decision_appeal_leave_title(),
        unsaved: m.decision_appeal_leave_unsaved(),
        pending: m.decision_appeal_leave_pending(),
        discardTitle: m.decision_appeal_discard_title(),
        discardUnsaved: m.decision_appeal_discard_unsaved(),
        discardPending: m.decision_appeal_discard_pending(),
        discardAction: m.decision_appeal_discard(),
      }}
    >
      {props.onAppeal && props.onRefresh ? <DecisionFixture {...props} /> : <DecisionSessionPage {...props} />}
    </AuthoringDepartureBoundary>
  );
}

function DecisionFixture(props: DecisionPageProps) {
  const [source, setSource] = useState({ page: props.page, revision: 0 });
  if (source.page !== props.page) {
    setSource({ page: props.page, revision: source.revision + 1 });
    return null;
  }
  return <DecisionVisit key={source.revision} {...props} />;
}

const emptySubscribe = () => () => {};
const zeroSnapshot = () => 0;

function DecisionSessionPage(props: DecisionPageProps) {
  return (
    <DecisionBoundPage
      key={`${props.page.readGeneration ?? props.page.decision.id}:${props.page.nativeSourceFingerprint}`}
      {...props}
    />
  );
}

function DecisionBoundPage(props: DecisionPageProps) {
  // Initialize the existing imperative token from the real session hook; admission uses the exact cache source.
  useSession();
  const client = useContext(QueryClientContext);
  const original = useRef({
    now: props.now ?? Date.now(),
    onAppeal: props.onAppeal,
    onRefresh: props.onRefresh,
    navigation: props.navigation,
    isCurrent: props.isCurrent,
    canCommand: props.canCommand,
    accepts: props.accepts,
  }).current;
  const originalDecision = useRef({
    ...decisionIdentity(props.page),
    viewerId: props.page.viewerId,
  }).current;
  const originalLocale = useRef(getLocale()).current;
  const [page, setPage] = useState<DecisionPage | null>(props.page);
  const departed = useRef(false);
  const [owner, setOwner] = useState(() =>
    client && typeof window !== 'undefined'
      ? createPrivateReaderLifetime(client, props.page, decisionReadKey(props.page.decision.id), props.navigation)
      : null,
  );
  const originalClient = useRef(client).current;
  const [retiredReadState, setRetiredReadState] = useState<DecisionReadState | null>(null);
  const ownerSnapshot = useSyncExternalStore(
    owner?.subscribe ?? emptySubscribe,
    owner?.snapshot ?? zeroSnapshot,
    zeroSnapshot,
  );
  useEffect(() => {
    if (owner && (!owner.healthy() || !owner.available())) setPage(null);
  }, [owner, ownerSnapshot]);
  if (
    client !== originalClient ||
    props.navigation !== original.navigation ||
    props.onRefresh !== original.onRefresh ||
    props.onAppeal !== original.onAppeal ||
    getLocale() !== originalLocale ||
    !sameDecision(props.page.decision, originalDecision) ||
    props.page.nativeSourceFingerprint !== originalDecision.nativeSourceFingerprint ||
    props.page.viewerId !== originalDecision.viewerId
  )
    owner?.retire();
  if (typeof window !== 'undefined' && !client) return <DecisionReadStatus state="closed" />;
  if (departed.current) return <DecisionReadStatus state="closed" />;
  if (owner && (!owner.healthy() || !owner.available())) {
    return (
      <DecisionFreshRecovery
        key={page?.readGeneration ?? originalDecision.id}
        state={retiredReadState ?? (owner.healthy() ? 'unavailable' : 'closed')}
        original={originalDecision}
        read={original.onRefresh ?? refreshDecision}
        allowed={() => !departed.current && client === originalClient && owner.canRecover()}
        prepare={(id, read) => prepareDecisionRead(client!, id, read)}
        onAdmit={(next) => {
          if (departed.current) return;
          owner.retire();
          setRetiredReadState(null);
          setOwner(createPrivateReaderLifetime(client!, next, decisionReadKey(next.decision.id), original.navigation));
          setPage(next);
        }}
      />
    );
  }
  if (!page) return <DecisionReadStatus state="closed" />;
  return (
    <div
      onClickCapture={(event) => {
        if ((event.target as Element).closest('a') && owner && (!owner.isCurrent() || !owner.available()))
          event.preventDefault();
      }}
    >
      <DecisionVisit
        key={`${page.readGeneration ?? 'presenter'}:${page.nativeSourceFingerprint}`}
        page={page}
        now={original.now}
        {...(original.onAppeal ? { onAppeal: original.onAppeal } : {})}
        {...(original.onRefresh ? { onRefresh: original.onRefresh } : {})}
        {...(original.isCurrent ? { isCurrent: original.isCurrent } : {})}
        {...(original.canCommand ? { canCommand: original.canCommand } : {})}
        {...(original.accepts ? { accepts: original.accepts } : {})}
        {...(owner
          ? {
              isCurrent: owner.isCurrent,
              canCommand: owner.canCommand,
              accepts: owner.accepts,
              adopt: (next) =>
                setPage({
                  ...next,
                  ...(page.readGeneration === undefined ? {} : { readGeneration: page.readGeneration }),
                }),
              replace: (state: DecisionReadState = 'closed') => {
                setPage(null);
                setRetiredReadState(state);
                owner.retire();
              },
              retire: () => {
                departed.current = true;
                setPage(null);
                owner.retire();
              },
            }
          : {})}
      />
    </div>
  );
}

/** Explicit fresh read creates a new observation; the retired owner never borrows it. */
function DecisionFreshRecovery({
  state: initial,
  original,
  read,
  prepare,
  allowed,
  onAdmit,
}: {
  state: DecisionReadState;
  original: DecisionIdentity;
  read: (id: string) => Promise<DecisionPage>;
  prepare: (id: string, read: (id: string) => Promise<DecisionPage>) => Promise<DecisionPage>;
  allowed: () => boolean;
  onAdmit: (page: DecisionPage) => void;
}) {
  const [state, setState] = useState(initial);
  const connection = useRef({ active: true, serial: 0 });
  const pending = useRef(false);
  useEffect(() => {
    connection.current.active = true;
    return () => {
      connection.current.active = false;
      connection.current.serial++;
    };
  }, []);
  async function retry() {
    if (pending.current || !connection.current.active || !allowed()) return;
    pending.current = true;
    const ticket = connection.current.serial;
    const current = () => connection.current.active && ticket === connection.current.serial && allowed();
    setState('loading');
    try {
      const next = await prepare(original.id, read);
      if (!current()) return;
      if (!sameDecision(next.decision, original)) setState('closed');
      else onAdmit(next);
    } catch (error) {
      if (current()) setState(decisionReadFailure(error));
    } finally {
      if (current()) pending.current = false;
    }
  }
  return <DecisionReadStatus state={state} onRetry={() => void retry()} />;
}

function trackedAuthorAppeal(decision: DecisionPage['decision']) {
  if (decision.targetKind === 'board') return null;
  if (!decision.viewer?.affectedAuthor || !decision.appeal) return null;
  const { id, outcome } = decision.appeal;
  return { id, outcome };
}

/** Native reads and commands remain the only outcome authority; this state lives for one admitted visit. */
function DecisionVisit({
  page,
  now = Date.now(),
  onAppeal = sendAppeal,
  onRefresh,
  isCurrent = () => true,
  canCommand = () => true,
  accepts,
  adopt,
  retire,
  replace,
}: DecisionPageProps & {
  adopt?: (page: DecisionPage) => void;
  retire?: () => void;
  replace?: (state?: DecisionReadState) => void;
}) {
  // Keep an in-place submission result in the same viewport as the form it replaces.
  const openedWithAppeal = useRef(Boolean(page.decision.appeal)).current;
  const [current, setCurrent] = useState<DecisionPage | null>(page);
  const [confirmedAppeal, setConfirmedAppeal] = useState(() => trackedAuthorAppeal(page.decision));
  const [readState, setReadState] = useState<DecisionReadState>('unavailable');
  const [composition] = useState(createDecisionAppealIntent);
  const [, redraw] = useState(0);
  const text = composition.text;
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [readback, setReadback] = useState<DecisionAppealReadback['state'] | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [checkCurrent, setCheckCurrent] = useState(false);
  const [receiptId, setReceiptId] = useState<string>();
  const [receiptChecks, setReceiptChecks] = useState(0);
  const busy = sending || refreshing || checkCurrent;
  const pending = useRef(false);
  const reading = useRef(false);
  // Invalidate in-flight status checks immediately, including when React batches a fast reread.
  const [statusVersion, setStatusVersion] = useState(0);
  const lifetime = useRef({ active: true, retired: false, serial: 0, readSerial: 0, statusVersion: 0 });
  const outcomeFocus = useRef<{
    serial: number;
    decision: DecisionPage['decision'];
    nativeSourceFingerprint: string;
    control: HTMLButtonElement;
  } | null>(null);
  const keyboardActivation = useRef<HTMLButtonElement | null>(null);
  const keyboardClick = useRef<HTMLButtonElement | null>(null);
  const pendingOutcome = useRef<HTMLParagraphElement | null>(null);
  const clearOutcomeFocus = () => {
    outcomeFocus.current = null;
  };
  function leave() {
    lifetime.current.retired = true;
    lifetime.current.active = false;
    lifetime.current.serial++;
    lifetime.current.readSerial++;
    clearOutcomeFocus();
    composition.discard();
    setAcknowledged(false);
    setReadback(null);
    retire?.();
  }
  function discard() {
    // Forget local recovery without claiming that the native request was cancelled.
    lifetime.current.serial++;
    clearOutcomeFocus();
    pending.current = false;
    composition.discard();
    setCheckCurrent(false);
    setSending(false);
    setFeedback(null);
    redraw((value) => value + 1);
  }
  function closeReceipt() {
    setCurrent(null);
    setReadState('closed');
    setConfirmedAppeal(null);
    setAcknowledged(false);
    setReadback(null);
    setStatusVersion(++lifetime.current.statusVersion);
    discard();
    replace?.('closed');
  }
  const active = () => lifetime.current.active && !lifetime.current.retired && isCurrent();
  useEffect(() => {
    const cancel = () => {
      clearOutcomeFocus();
      keyboardActivation.current = null;
      keyboardClick.current = null;
    };
    const focusMoved = (event: FocusEvent) => {
      const pending = outcomeFocus.current;
      if (
        pending &&
        event.target !== pending.control &&
        !(event.target === pending.control.ownerDocument.body && !pending.control.isConnected)
      )
        clearOutcomeFocus();
    };
    const focusLeft = (event: FocusEvent) => {
      const pending = outcomeFocus.current;
      if (pending && event.target === pending.control)
        queueMicrotask(() => {
          if (outcomeFocus.current === pending && pending.control.isConnected) clearOutcomeFocus();
        });
    };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('focusin', focusMoved, true);
    document.addEventListener('focusout', focusLeft, true);
    return () => {
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', focusMoved, true);
      document.removeEventListener('focusout', focusLeft, true);
      clearOutcomeFocus();
    };
  }, []);
  const departure = useAuthoringDeparture(
    () => active() && composition.needsDecision,
    () => active() && composition.unresolved,
    JSON.stringify([decisionIdentity(page), text, sending, composition.unresolved]),
    discard,
    leave,
  );
  useEffect(() => {
    lifetime.current.active = !lifetime.current.retired;
    return () => {
      lifetime.current.active = false;
      lifetime.current.serial++;
      lifetime.current.readSerial++;
      // StrictMode may reconnect synchronously; async work is fenced immediately.
      queueMicrotask(() => {
        if (!lifetime.current.active) composition.discard();
      });
    };
  }, [composition]);
  const displayed = current ?? page;
  const { decision } = displayed;
  const appeal = decision.appeal;
  const trackedAppeal = confirmedAppeal?.id === appeal?.id ? confirmedAppeal : null;
  const reviewOutcome = appeal?.outcome ?? trackedAppeal?.outcome ?? null;
  // A status-only receipt can settle the outcome, never the review text or target visibility.
  const needsDecisionRead = !!reviewOutcome && !appeal?.outcome;
  // A command receipt can precede the composed decision. Stop as soon as the exact appeal
  // appears. A human review in progress does not authorize further checks.
  const waitingForReceipt = !!receiptId && acknowledged && !appeal && readback === 'available';
  const wait = waitingForReceipt ? (receiptDelays[receiptChecks] ?? null) : null;
  useVisibleRead(displayed, sending || refreshing ? null : checkCurrent ? 0 : wait, () => {
    if (!active() || pending.current || reading.current) return;
    if (checkCurrent) setCheckCurrent(false);
    else setReceiptChecks((n) => n + 1);
    void refresh(true);
  });
  const manuscript = decision.targetKind === 'manuscript';
  const postRevision = decision.targetKind === 'post' && decision.revisionId !== undefined;
  const revisionRestriction = (manuscript || postRevision) && decision.revisionId !== undefined;
  const targetKind = {
    post: m.reporter_status_post,
    thread: m.reporter_status_thread,
    board: m.reporter_status_board,
    manuscript: revisionRestriction ? m.decision_manuscript_revision : m.decision_manuscript,
  }[decision.targetKind]();
  const originalStatus = postRevision
    ? m.modversion_restricted()
    : revisionRestriction
      ? m.decision_status_revision_restricted()
      : m.decision_status_taken_down();
  const locale = getLocale();
  const advice = decision.viewer?.appeal;
  // A manuscript receipt can outlive the document. Discussion context never identifies it.
  const target = decision.targetContext;
  const wrongTarget =
    target?.state === 'available' &&
    ((decision.targetKind === 'post' && (target.kind !== 'thread' || target.postId !== decision.targetId)) ||
      (decision.targetKind === 'thread' &&
        (target.kind !== 'thread' || target.threadId !== decision.targetId || target.postId !== null)));
  const staleTarget = refreshing || readback === 'unavailable';
  const context = manuscript || wrongTarget || needsDecisionRead || staleTarget ? undefined : target;
  const allowed = advice?.state === 'permitted' && canCommand() && !acknowledged;
  const adviceMessage =
    advice?.state === 'unsupported'
      ? m.decision_appeal_unsupported()
      : advice?.state === 'unavailable'
        ? advice.reason === 'deadline_passed'
          ? m.decision_appeal_expired()
          : advice.reason === 'already_appealed'
            ? m.decision_appeal_already()
            : advice.reason === 'not_affected_author'
              ? m.decision_author_only()
              : m.decision_appeal_advice_unavailable()
        : m.decision_appeal_advice_unavailable();
  const count = Array.from(text).length;
  const locked =
    feedback === 'uncertain' || ((feedback === 'refused' || feedback === 'conflict') && readback !== 'available');
  const outcome =
    reviewOutcome === 'reversed'
      ? m.decision_appeal_reversed()
      : reviewOutcome === 'upheld'
        ? m.decision_appeal_upheld()
        : appeal
          ? m.decision_status_pending()
          : originalStatus;
  const feedbackText =
    feedback === 'conflict'
      ? m.decision_appeal_conflict()
      : feedback === 'uncertain'
        ? m.decision_appeal_uncertain()
        : feedback === 'invalid'
          ? m.decision_appeal_too_long()
          : m.decision_appeal_refused();
  useEffect(() => {
    const pending = outcomeFocus.current;
    if (!pending) return;
    if (
      !active() ||
      pending.serial !== lifetime.current.serial ||
      !sameDecision(pending.decision, decision) ||
      pending.nativeSourceFingerprint !== displayed.nativeSourceFingerprint
    ) {
      clearOutcomeFocus();
      return;
    }
    if (!appeal || appeal.outcome !== null) {
      if (appeal) clearOutcomeFocus();
      return;
    }
    const summary = pendingOutcome.current;
    if (!summary) return;
    const activeElement = summary.ownerDocument.activeElement;
    if (
      pending.control.isConnected ||
      (activeElement !== pending.control && activeElement !== summary.ownerDocument.body)
    ) {
      clearOutcomeFocus();
      return;
    }
    clearOutcomeFocus();
    summary.focus();
  }, [current]);

  function matchesAppeal(next: DecisionPage['decision']) {
    if (receiptId && next.appeal && next.appeal.id !== receiptId) return false;
    if (!confirmedAppeal) return true;
    const receipt = trackedAuthorAppeal(next);
    return (
      receipt !== null &&
      receipt.id === confirmedAppeal.id &&
      (!confirmedAppeal.outcome || !receipt.outcome || receipt.outcome === confirmedAppeal.outcome)
    );
  }

  function admit(next: DecisionPage) {
    if (!confirmedAppeal?.outcome) setConfirmedAppeal(trackedAuthorAppeal(next.decision));
    setCurrent(next);
    adopt?.(next);
  }

  async function submit(retry = false, keyboardControl: HTMLButtonElement | null = null) {
    if (!active() || !canCommand() || pending.current || reading.current) return;
    if (!retry && (composition.unresolved || locked || !allowed || count < 1 || count > 2000)) return;
    if (retry && (feedback !== 'uncertain' || !composition.unresolved)) return;
    const token = ++lifetime.current.serial;
    const command = retry
      ? composition.retry()!
      : composition.freeze(decision.id, Object.fromEntries(new Headers(csrfHeaders()).entries()));
    outcomeFocus.current =
      keyboardControl && document.activeElement === keyboardControl && !decision.appeal
        ? { serial: token, decision, nativeSourceFingerprint: page.nativeSourceFingerprint, control: keyboardControl }
        : null;
    pending.current = true;
    setStatusVersion(++lifetime.current.statusVersion);
    setSending(true);
    setFeedback(null);
    setReadback(null);
    try {
      if (!active() || !canCommand()) return;
      const result = await onAppeal(command);
      if (!active() || lifetime.current.serial !== token) return;
      if (composition.retry() !== command) return;
      if (result.state === 'denied') return closeReceipt();
      if (result.state === 'acknowledged' || result.state === 'conflict') {
        setReadback(result.readback.state);
        if (
          result.readback.state === 'available' &&
          (result.readback.nativeSourceFingerprint !== page.nativeSourceFingerprint ||
            !sameDecision(result.readback.decision, page.decision) ||
            !matchesAppeal(result.readback.decision) ||
            (result.state === 'acknowledged' &&
              result.receiptId &&
              result.readback.decision.appeal &&
              result.readback.decision.appeal.id !== result.receiptId))
        ) {
          return closeReceipt();
        }
        if (result.readback.state === 'available') {
          const refreshed = {
            ...page,
            decision: result.readback.decision,
            ...(page.readGeneration === undefined ? {} : { readGeneration: page.readGeneration }),
          };
          admit(refreshed);
        }
        if (result.state === 'acknowledged') {
          composition.settle(true);
          setAcknowledged(true);
          setReceiptId(result.receiptId);
          setFeedback(null);
        } else {
          composition.settle();
          setFeedback('conflict');
        }
      } else {
        if (result.state !== 'failed') composition.settle();
        setFeedback(result.state === 'failed' ? 'uncertain' : result.state);
        if (result.state !== 'invalid') setCheckCurrent(true);
      }
    } catch {
      if (active() && lifetime.current.serial === token) {
        setFeedback('uncertain');
        setCheckCurrent(true);
      }
    } finally {
      if (active() && lifetime.current.serial === token) {
        pending.current = false;
        setSending(false);
      }
    }
  }

  async function refresh(automatic = false) {
    if (!active() || pending.current || reading.current) return;
    const token = ++lifetime.current.readSerial;
    reading.current = true;
    setStatusVersion(++lifetime.current.statusVersion);
    setRefreshing(true);
    if (!current) setReadState('loading');
    setReadback(null);
    try {
      const next = onRefresh
        ? await onRefresh(decision.id)
        : await refreshDecision(
            decision.id,
            page.readerOrigin,
            () => active() && lifetime.current.readSerial === token,
          );
      if (!active() || lifetime.current.readSerial !== token) return;
      if (
        !sameDecisionObservation(next, page) ||
        next.viewerId !== page.viewerId ||
        (page.readerOrigin && !samePrivateReader(page.readerOrigin, next.readerOrigin)) ||
        !matchesAppeal(next.decision) ||
        (accepts ? !(await accepts(next)) : next.sessionEpoch !== page.sessionEpoch)
      ) {
        return closeReceipt();
      }
      if (!active() || lifetime.current.readSerial !== token) return;
      const admitted = {
        ...next,
        ...(page.readGeneration === undefined ? {} : { readGeneration: page.readGeneration }),
      };
      admit(admitted);
      if (automatic || acknowledged) setReadback('available');
      if (!automatic && !composition.unresolved) setFeedback(null);
    } catch (error) {
      if (active() && lifetime.current.readSerial === token) {
        const state = decisionReadFailure(error);
        if (automatic && state === 'unavailable') {
          setReadback('unavailable');
          return;
        }
        setCurrent(null);
        setReadState(state);
        if (state !== 'unavailable') {
          setConfirmedAppeal(null);
          setAcknowledged(false);
          setReadback(null);
          discard();
          replace?.(state);
        }
      }
    } finally {
      if (active() && lifetime.current.readSerial === token) {
        reading.current = false;
        setRefreshing(false);
      }
    }
  }

  if (!current) return <DecisionReadStatus state={readState} busy={busy} onRetry={() => void refresh()} />;

  return (
    <article
      className="mx-auto w-full min-w-0 max-w-5xl space-y-6 py-3 wrap-anywhere sm:py-6"
      aria-labelledby="decision-heading"
      aria-busy={busy}
      onKeyDownCapture={(event) => {
        const target = event.target;
        keyboardActivation.current =
          target instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ') ? target : null;
      }}
      onClickCapture={(event) => {
        const target = event.target;
        keyboardClick.current =
          target instanceof HTMLButtonElement && keyboardActivation.current === target ? target : null;
        keyboardActivation.current = null;
      }}
      onPointerDownCapture={() => {
        keyboardActivation.current = null;
        keyboardClick.current = null;
        clearOutcomeFocus();
      }}
    >
      <header className="space-y-3 border-b pb-4">
        <a href={localizeHref('/inbox')} className={moderationLink}>
          <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          {m.decision_back()}
        </a>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 id="decision-heading" className="min-w-0 text-2xl font-semibold tracking-tight sm:text-3xl">
            {m.decision_heading()}
          </h1>
          {readback !== 'unavailable' && !waitingForReceipt && !needsDecisionRead && (
            <Button className={moderationControl} variant="outline" disabled={busy} onClick={() => void refresh()}>
              <RefreshCw aria-hidden="true" />
              {refreshing ? m.decision_refreshing() : m.decision_refresh()}
            </Button>
          )}
        </div>
        <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_fit-content(40%)] sm:gap-6">
          <section className="min-w-0 space-y-1" aria-labelledby="decision-current-outcome" role="status">
            <ContentItemHeading
              id="decision-current-outcome"
              level={2}
              className="text-sm font-medium text-muted-foreground"
            >
              {m.decision_current_outcome()}
            </ContentItemHeading>
            <p className="text-xl font-semibold tracking-tight">{outcome}</p>
            {reviewOutcome || (revisionRestriction && manuscript) ? (
              <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                {reviewOutcome ? m.decision_outcome_independent() : m.decision_revision_effect()}
              </p>
            ) : null}
          </section>
          {!appeal && !acknowledged && decision.appealDeadline ? (
            <dl className="min-w-0 space-y-1 text-sm leading-6 sm:border-s sm:ps-6">
              <dt className="font-semibold">{m.decision_deadline_label()}</dt>
              <dd className="tabular-nums">
                <DecisionTime instant={decision.appealDeadline} now={now} locale={locale} />
              </dd>
            </dl>
          ) : null}
        </div>
        <section className="min-w-0 space-y-1" aria-labelledby="decision-applies">
          <ContentItemHeading id="decision-applies" level={2} className="sr-only">
            {m.decision_current_target()}
          </ContentItemHeading>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge variant="outline" className="max-w-full whitespace-normal wrap-anywhere">
              {targetKind}
            </Badge>
            {context?.state === 'available' ? (
              <div className="min-w-0 wrap-anywhere text-sm">
                {context.kind === 'thread' ? (
                  <a
                    className={`${moderationLink} text-base font-semibold underline`}
                    href={threadLocation(
                      locale,
                      { id: context.threadId, title: context.threadTitle },
                      undefined,
                      context.postId ?? undefined,
                    )}
                  >
                    {context.threadTitle || m.threads_untitled()}
                  </a>
                ) : (
                  <p className="text-muted-foreground">{m.decision_target_available()}</p>
                )}
              </div>
            ) : (
              <p className="flex-1 min-w-40 text-sm leading-6 text-muted-foreground">
                {context?.state === 'concealed'
                  ? m.decision_target_concealed()
                  : m.decision_target_context_unavailable()}
              </p>
            )}
            {needsDecisionRead && !busy && readback !== 'unavailable' ? (
              <Button
                type="button"
                variant="outline"
                className={moderationControl}
                disabled={busy}
                onClick={() => void refresh()}
              >
                {refreshing ? m.decision_refreshing() : m.moderation_decision_read_retry()}
              </Button>
            ) : null}
          </div>
          <RevisionScope decision={decision} />
          {postRevision &&
          appeal?.outcome === 'reversed' &&
          context?.state === 'available' &&
          isReporterStatusId(decision.revisionId) &&
          isReporterStatusId(decision.targetId) ? (
            <a
              className={moderationLink}
              target="_blank"
              rel="noopener noreferrer"
              href={exactRevisionHref({ postId: decision.targetId, revisionId: decision.revisionId }, locale)}
            >
              {m.revision_history_open_exact()}
            </a>
          ) : null}
        </section>
        {allowed && !appeal && !locked && !sending ? (
          <Button
            variant="outline"
            className="min-h-11 lg:hidden"
            onClick={() => document.getElementById('appeal-statement')?.focus()}
          >
            {m.decision_appeal_heading()}
          </Button>
        ) : null}
      </header>
      <ContentItemFrame
        as="div"
        className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-8"
      >
        <div className="min-w-0 space-y-6">
          <section className="min-w-0 space-y-3" aria-labelledby="decision-reasons">
            <ContentItemHeading id="decision-reasons" level={2} className="text-lg font-semibold">
              {m.decision_original_heading()}
            </ContentItemHeading>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm leading-6 text-muted-foreground">
              {appeal ? <p>{revisionRestriction ? originalStatus : m.decision_original_action()}</p> : null}
              <p>
                {m.decision_decided_label()} <DecisionTime instant={decision.decidedAt} now={now} locale={locale} />
              </p>
            </div>
            <ContentItemHeading level={3} className="text-sm font-semibold">
              {m.decision_reasons_heading()}
            </ContentItemHeading>
            <blockquote className="max-w-prose border-s-2 ps-4 leading-7 whitespace-pre-wrap wrap-anywhere">
              {decision.statement}
            </blockquote>
          </section>
        </div>
        <section
          className={`min-w-0 space-y-4 lg:border-s lg:ps-8 ${openedWithAppeal ? 'row-start-1 border-b pb-6 lg:col-start-2 lg:border-b-0 lg:pb-0' : 'border-t pt-6 lg:border-t-0 lg:pt-0'}`}
          aria-labelledby="decision-appeal"
        >
          <ContentItemHeading id="decision-appeal" level={2} className="text-lg font-semibold">
            {appeal || acknowledged ? m.moderation_workbench_triage_appeal() : m.decision_appeal_heading()}
          </ContentItemHeading>
          {appeal ? (
            <div className="space-y-3">
              <p
                ref={reviewOutcome ? null : pendingOutcome}
                tabIndex={reviewOutcome ? undefined : -1}
                className="flex items-center gap-2 rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {reviewOutcome ? (
                  <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <Clock3 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                {reviewOutcome ? m.decision_review_heading() : m.decision_appeal_pending()}
              </p>
              {appeal.outcome && appeal.statement ? (
                <blockquote className="border-s-2 border-primary/30 ps-4 whitespace-pre-wrap wrap-anywhere text-sm leading-7">
                  {appeal.statement}
                </blockquote>
              ) : null}
              {appeal.outcome && appeal.resolvedAt ? (
                <p className="text-xs text-muted-foreground">
                  {m.decision_resolved_label()} <DecisionTime instant={appeal.resolvedAt} now={now} locale={locale} />
                </p>
              ) : null}
              {decision.viewer?.affectedAuthor && displayed.readerOrigin && !busy && !needsDecisionRead ? (
                <OwnAppealStatusControl
                  key={`${appeal.id}:${statusVersion}`}
                  selection={{ id: appeal.id, decisionId: decision.id }}
                  readerOrigin={displayed.readerOrigin}
                  isCurrent={() => active() && statusVersion === lifetime.current.statusVersion}
                  knownOutcome={trackedAppeal ? reviewOutcome : null}
                  onDenied={closeReceipt}
                  onResolved={(outcome) => {
                    if (!trackedAppeal || reviewOutcome) return;
                    setConfirmedAppeal({ id: trackedAppeal.id, outcome });
                    setReadback(null);
                    setCheckCurrent(true);
                  }}
                />
              ) : null}
            </div>
          ) : allowed ? (
            <form
              className="space-y-3"
              aria-labelledby="decision-appeal"
              onSubmit={(event) => {
                event.preventDefault();
                const submitter = (event.nativeEvent as SubmitEvent).submitter;
                const keyboardControl =
                  submitter instanceof HTMLButtonElement && keyboardClick.current === submitter ? submitter : null;
                keyboardClick.current = null;
                void submit(false, keyboardControl);
              }}
            >
              <p className="text-sm leading-6 text-muted-foreground">{m.decision_appeal_privacy()}</p>
              <label htmlFor="appeal-statement" className="block text-sm font-medium">
                {m.decision_appeal_prompt()}
              </label>
              <Textarea
                id="appeal-statement"
                name="statement"
                value={text}
                onChange={(event) => {
                  composition.change(event.target.value);
                  redraw((value) => value + 1);
                  setFeedback(null);
                }}
                disabled={sending || locked}
                rows={5}
                className="min-h-36 scroll-mt-56 text-base leading-6 wrap-anywhere"
                aria-describedby="appeal-count"
                aria-invalid={feedback === 'invalid' || count > 2000}
              />
              <p id="appeal-count" className="text-end text-xs text-muted-foreground tabular-nums">
                {m.decision_appeal_count({ count })}
              </p>
              <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-center">
                <Button
                  type="submit"
                  className={`${moderationControl} w-full sm:w-auto`}
                  disabled={busy || locked || count < 1 || count > 2000}
                >
                  {sending ? m.decision_appeal_sending() : m.decision_appeal_submit()}
                </Button>
                {composition.needsDecision && !composition.unresolved ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={`${moderationControl} w-full sm:w-auto`}
                    onClick={() => departure.requestDiscard()}
                  >
                    {m.decision_appeal_discard()}
                  </Button>
                ) : null}
              </div>
            </form>
          ) : null}
          {!appeal && !allowed && !acknowledged ? (
            <p className="text-sm leading-6 text-muted-foreground">{adviceMessage}</p>
          ) : null}

          {acknowledged ? (
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-sm font-medium leading-6" role="status">
                {m.decision_appeal_acknowledged()}
              </p>
              {decision.targetKind !== 'post' && text ? (
                <blockquote className="border-s-2 border-border ps-4 whitespace-pre-wrap wrap-anywhere text-sm leading-7">
                  {text}
                </blockquote>
              ) : null}
            </div>
          ) : null}
          {readback === 'unavailable' || (waitingForReceipt && wait === null) ? (
            <div className="space-y-2 border-t pt-4 text-sm leading-6">
              <p role="status">
                {needsDecisionRead ? m.moderation_decision_read_unavailable() : m.decision_readback_unavailable()}
              </p>
              <Button variant="outline" className={moderationControl} disabled={busy} onClick={() => void refresh()}>
                {m.decision_refresh()}
              </Button>
            </div>
          ) : waitingForReceipt || checkCurrent ? (
            <p role="status" className="text-sm text-muted-foreground">
              {m.decision_refreshing()}
            </p>
          ) : null}
          {feedback ? (
            <div className="space-y-3 border-s-2 border-destructive ps-4">
              <p role="alert" className="text-sm leading-6">
                {feedbackText}
              </p>
              <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-center">
                {feedback === 'uncertain' ? (
                  <Button
                    variant="outline"
                    className={`${moderationControl} w-full sm:w-auto`}
                    disabled={busy}
                    onClick={(event) => {
                      const keyboardControl =
                        keyboardClick.current === event.currentTarget ? event.currentTarget : null;
                      keyboardClick.current = null;
                      void submit(true, keyboardControl);
                    }}
                  >
                    {m.decision_retry_same()}
                  </Button>
                ) : null}
                {composition.unresolved && composition.needsDecision ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={`${moderationControl} w-full sm:w-auto`}
                    onClick={() => departure.requestDiscard()}
                  >
                    {m.decision_appeal_discard()}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
          {!acknowledged && !composition.unresolved && text && (appeal || !allowed || locked) ? (
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-xs font-medium text-muted-foreground">{m.decision_draft_label()}</p>
              <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-6">{text}</p>
              {composition.needsDecision ? (
                <Button
                  type="button"
                  variant="outline"
                  className={`${moderationControl} w-full sm:w-auto`}
                  onClick={() => departure.requestDiscard()}
                >
                  {m.decision_appeal_discard()}
                </Button>
              ) : null}
            </div>
          ) : null}
        </section>
      </ContentItemFrame>
      <ModerationReference
        label={m.moderation_workbench_case_reference()}
        fields={[
          { label: m.moderation_case_details_decision_id(), value: decision.id },
          ...(appeal ? [{ label: m.moderation_case_details_appeal_id(), value: appeal.id }] : []),
        ]}
      >
        <p className="max-w-prose pb-3 text-xs leading-6 text-muted-foreground">{m.decision_target_independent()}</p>
      </ModerationReference>
    </article>
  );
}

function decisionIdentity(page: DecisionPage) {
  const { id, targetKind, targetId, revisionId, postRestriction } = page.decision;
  return {
    id,
    targetKind,
    targetId,
    ...(revisionId === undefined ? {} : { revisionId }),
    ...(postRestriction === undefined ? {} : { postRestriction }),
    nativeSourceFingerprint: page.nativeSourceFingerprint,
  };
}

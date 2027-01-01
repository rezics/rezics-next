import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readWithin } from '../kernel/read-deadline';
import { websiteSignInHref } from '../session/return-target';
import { ENABLED_CONTENT_VOTES, isEnabledContentVote } from '@rezics/client';
import { Reactions, type ReactionKind } from '@rezics/ui/reactions';
import { QueryClientContext } from '@tanstack/react-query';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { sessionCsrfToken } from '../reader/lifetime/index';
import { changeReaction, readReaction } from './reactions';
import {
  subjectReactionKinds,
  type ChangeReactionInput,
  type ReactionFailure,
  type ReactionSnapshot,
} from './reaction-request';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactionCommandRecovery } from './contract/reaction-recovery';
import { observeReactionSession } from './reaction-session';

function reactionLabels(failed: string | null, locale: string) {
  const options = { locale: locale as Locale };
  return {
    upvote: m.reaction_upvote({}, options),
    downvote: m.reaction_downvote({}, options),
    votesUnavailable: m.feed_action_votes_unavailable({}, options),
    like: m.reaction_like({}, options),
    love: m.reaction_love({}, options),
    laugh: m.reaction_laugh({}, options),
    insightful: m.reaction_insightful({}, options),
    sad: m.reaction_sad({}, options),
    react: m.reaction_react({}, options),
    reactions: m.reaction_reactions({}, options),
    choose: m.reaction_choose({}, options),
    failed: failed ?? m.reaction_failed({}, options),
  };
}

function refusalText(failure: ReactionFailure): string {
  switch (failure.reason) {
    case 'closed':
      return m.platform_closed_message();
    case 'forbidden':
      return m.reaction_forbidden();
    case 'invalid':
      return m.reaction_invalid();
    case 'rate-limited':
      return m.reaction_rate_limited({ seconds: failure.retryAfter ?? 1 });
    default:
      return m.reaction_unavailable();
  }
}

export type ThreadReactionsProps = {
  target: { kind: 'thread' | 'post' | 'subject'; id: string };
  counts: Partial<Record<ReactionKind, number>>;
  completeCounts?: boolean;
  value: ReactionKind | null;
  signedIn: boolean;
  returnTo: string;
  onMutation?: (kind: ReactionKind | null) => Promise<void>;
  personalReady?: boolean;
  /** Selected community cards keep one explicit command pending instead of accepting queued choices. */
  queueChanges?: boolean;
  canStart?: boolean;
  /** Stable native operation lease: aggregate readback cannot replace an uncertain owner. */
  readAuthority?: object;
  allowedKinds?: readonly ReactionKind[];
  /** Home can deliberately forget an uncertain command, then refresh its source. */
  allowDiscard?: boolean;
  onDiscard?: () => void;
  commandRecovery?: ReactionCommandRecovery;
  /** Native advice can withhold the signed-out entry without granting a writable viewer slot. */
  signInAllowed?: boolean;
  readOnly?: boolean;
  reactionOrigin?: { key: string; reader: string | null; isCurrent(): boolean };
  /** Feed callers reconcile one successful explicit write with the existing bounded point reader. */
  settleWithRead?: boolean;
  /** Keep the aggregate projection unchanged until its authoritative point read settles. */
  optimistic?: boolean;
  /** A supplied Home baseline requires a current projected watermark before point-read settlement. */
  sourceWatermark?: ReactionSnapshot['reactionsAsOf'];
  locale?: string;
  /** Explicitly illustrative transports for isolated stories; production callers leave this absent. */
  preparedTransport?: {
    change(input: { data: ChangeReactionInput; headers: HeadersInit }): Promise<{ ok: true } | ReactionFailure>;
    read(input: {
      data: ChangeReactionInput;
      headers: HeadersInit;
      signal?: AbortSignal;
    }): Promise<ReactionSnapshot | ReactionFailure>;
  };
};

export function ThreadReactions(props: ThreadReactionsProps) {
  const client = useContext(QueryClientContext);
  const observation = useMemo(() => observeReactionSession(client), [client]);
  const revision = useSyncExternalStore(observation.subscribe, observation.snapshot, observation.serverSnapshot);
  // A provider replacement is also a new caller, even if its initial session fields happen to match.
  const [provider, setProvider] = useState({ observation, visit: 0 });
  if (provider.observation !== observation) setProvider({ observation, visit: provider.visit + 1 });
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);

  const session = observation.read();
  // Standalone prepared views keep their explicit admission; a real client must have a known browser session.
  const sessionReady =
    !client || Boolean(observation.healthy() && session?.state === 'signed-in' && session.subject && session.csrfToken);
  const expectedReader = client && session?.state === 'signed-in' && session.subject ? session.subject : null;
  const originCurrent = props.reactionOrigin
    ? props.reactionOrigin.isCurrent() && props.reactionOrigin.reader === expectedReader
    : true;
  const readOnly = props.readOnly === true || (props.target.kind === 'subject' && !props.allowedKinds);
  const admitted =
    !readOnly && hydrated && props.signedIn && (props.personalReady ?? true) && sessionReady && originCurrent;
  const key = JSON.stringify([
    provider.visit,
    revision,
    props.target.kind,
    props.target.id,
    props.signedIn,
    props.personalReady ?? true,
    props.signInAllowed ?? true,
    props.readOnly ?? false,
    props.reactionOrigin?.key ?? null,
    props.readAuthority ? null : props.sourceWatermark,
    props.optimistic ?? true,
    props.allowedKinds,
    hydrated,
  ]);
  const desiredKey = useRef(key);
  desiredKey.current = key;
  return (
    <ReactionCaller
      key={key}
      {...props}
      readOnly={readOnly}
      admitted={admitted}
      disabled={!hydrated || !(props.personalReady ?? true) || !originCurrent || (props.signedIn && !sessionReady)}
      observation={observation}
      revision={revision}
      csrfToken={client ? (session?.csrfToken ?? '') : null}
      expectedReader={expectedReader}
      requireWatermark={Object.hasOwn(props, 'sourceWatermark')}
      {...(props.reactionOrigin ? { reactionOrigin: props.reactionOrigin } : {})}
      isDesired={() => desiredKey.current === key}
    />
  );
}

const unavailableCounts = Object.freeze({});

function ReactionCaller({
  target,
  counts: sourceCounts,
  completeCounts,
  value,
  signedIn,
  returnTo,
  onMutation,
  admitted,
  disabled,
  observation,
  revision,
  csrfToken,
  expectedReader,
  reactionOrigin,
  isDesired,
  settleWithRead,
  optimistic = true,
  locale,
  preparedTransport,
  sourceWatermark,
  signInAllowed,
  readOnly = false,
  allowedKinds,
  canStart = true,
  allowDiscard,
  onDiscard,
  commandRecovery,
  requireWatermark,
  queueChanges = true,
}: ThreadReactionsProps & {
  admitted: boolean;
  disabled: boolean;
  observation: ReturnType<typeof observeReactionSession>;
  revision: number;
  csrfToken: string | null;
  expectedReader: string | null;
  reactionOrigin?: { key: string; reader: string | null; isCurrent(): boolean };
  isDesired(): boolean;
  requireWatermark: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  type Intent = {
    kind: ReactionKind | null;
    commandId: string;
    phase: 'write' | 'read';
    data: ChangeReactionInput;
    headers: HeadersInit;
    send: NonNullable<ThreadReactionsProps['preparedTransport']>['change'];
    read: NonNullable<ThreadReactionsProps['preparedTransport']>['read'];
  };
  const unresolved = useRef<Intent | null>(null);
  const [recovery, setRecovery] = useState<Intent | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [discarded, setDiscarded] = useState(false);
  const retrying = useRef(false);
  const epoch = useRef(0);
  const generation = epoch.current;
  type KeyboardFocus = {
    commandId: string | null;
    element: HTMLElement;
    generation: number;
    stage: 'selection' | 'retry' | 'retrying' | 'handoff';
  };
  const keyboardFocus = useRef<KeyboardFocus | null>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const focusBoundary = useRef<HTMLDivElement>(null);
  // A discussion can disclose the reader's slot before its first aggregate row exists.
  // The page supplies a new empty map each render, which is not a new vote observation.
  const privateSlotOnly =
    target.kind !== 'subject' && settleWithRead === false && completeCounts === false && sourceWatermark === null;
  const counts = privateSlotOnly ? unavailableCounts : sourceCounts;
  const projection = useRef({ requireWatermark, privateSlotOnly, sourceWatermark });
  projection.current = { requireWatermark, privateSlotOnly, sourceWatermark };
  const pointRead = useRef<AbortController | null>(null);
  const controlled = useRef({ counts, value });
  controlled.current = { counts, value };
  const [resolved, setResolved] = useState<{
    snapshot: ReactionSnapshot;
    sourceCounts: typeof counts;
    sourceValue: typeof value;
  } | null>(null);
  // A later controlled page read replaces the point read; ordinary rerenders retain it.
  if (resolved && (resolved.sourceCounts !== counts || resolved.sourceValue !== value)) setResolved(null);
  const live = useRef(false);
  const [headers] = useState(() => ({ 'X-CSRF-Token': csrfToken ?? sessionCsrfToken() ?? '' }));
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      pointRead.current?.abort();
    };
  }, []);
  const current = () =>
    live.current &&
    admitted &&
    isDesired() &&
    observation.snapshot() === revision &&
    (reactionOrigin?.isCurrent() ?? true);

  useEffect(() => {
    const onPointerDown = () => {
      keyboardFocus.current = null;
    };
    const onFocusIn = (event: FocusEvent) => {
      const intent = keyboardFocus.current;
      if (intent && intent.stage !== 'handoff' && event.target !== intent.element) keyboardFocus.current = null;
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
    };
  }, []);

  function retain(intent: Intent, message: string = m.candidate_unavailable()) {
    if (!current()) return;
    const focus = keyboardFocus.current;
    const moveToRetry =
      focus?.stage === 'selection' &&
      focus.generation === generation &&
      focus.commandId === intent.commandId &&
      focus.element === document.activeElement;
    const keepRetryBoundary =
      focus?.stage === 'retrying' &&
      focus.commandId === intent.commandId &&
      focus.element === focusBoundary.current &&
      focus.element === document.activeElement;
    if (moveToRetry || keepRetryBoundary) focus!.stage = 'handoff';
    else if (focus?.commandId === intent.commandId) keyboardFocus.current = null;
    unresolved.current = intent;
    epoch.current++;
    flushSync(() => {
      setFailed(message);
      setRecovery(intent);
    });
    if (moveToRetry && focus) {
      const retry = retryButton.current;
      if (retry && current()) {
        focus.element = retry;
        focus.generation = epoch.current;
        focus.stage = 'retry';
        retry.focus();
      } else keyboardFocus.current = null;
    } else if (keepRetryBoundary && focus) {
      focus.generation = epoch.current;
      focus.element = focusBoundary.current!;
      focus.stage = 'retrying';
    }
  }

  async function submit(intent: Intent, replay: boolean) {
    const { data } = intent;
    let result: { ok: true } | ReactionFailure;
    try {
      result = intent.phase === 'read' ? { ok: true } : await intent.send({ data, headers: intent.headers });
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    if (result.ok) commandRecovery?.accepted(intent.commandId);
    else commandRecovery?.uncertain(intent.commandId);
    if (!current()) return;
    // A lost first response can leave the requested slot already visible. Until that is
    // known, keep the exact write, including its key. Home has a separate page-level owner.
    const observing =
      !result.ok && result.reason === 'unavailable' && !result.retryAfter && !replay && !commandRecovery;
    if (!result.ok && !observing) {
      if (result.reason === 'conflict') intent.phase = 'read';
      else {
        const message = refusalText(result);
        if (replay || result.reason === 'unavailable')
          retain(intent, result.reason === 'unavailable' ? undefined : message);
        else flushSync(() => setFailed(message));
        throw new Error(message);
      }
    }
    if (observing || replay || intent.phase === 'read' || settleWithRead) {
      // A replay's receipt may describe an older slot. Only a current point read settles it.
      if (!observing) intent.phase = 'read';
      const read = new AbortController();
      pointRead.current = read;
      let snapshot: ReactionSnapshot | ReactionFailure;
      try {
        snapshot = await readWithin(
          async (signal) => {
            if (observing && (document.visibilityState === 'hidden' || window.navigator.onLine === false))
              await nextVisibleRead(signal);
            if (!current()) throw new Error('Reaction visit retired');
            return intent.read({ data, headers, signal });
          },
          read.signal,
          12000,
        );
      } catch {
        snapshot = { ok: false, reason: 'unavailable' };
      } finally {
        if (pointRead.current === read) pointRead.current = null;
      }
      if (!current()) return;
      if (!snapshot.ok) {
        const message = refusalText(snapshot);
        retain(intent, snapshot.reason === 'unavailable' ? undefined : message);
        throw new Error(message);
      }
      // A stable operation can outlive an aggregate refresh. Validate both the issuing
      // projection and the one on screen when the point read returns.
      const asOf = snapshot.reactionsAsOf;
      const stale = [{ requireWatermark, privateSlotOnly, sourceWatermark }, projection.current].some(
        ({ requireWatermark, privateSlotOnly, sourceWatermark: floor }) =>
          requireWatermark &&
          !privateSlotOnly &&
          (!asOf ||
            (floor &&
              (asOf.epoch < floor.epoch ||
                (asOf.epoch === floor.epoch && BigInt(asOf.position) < BigInt(floor.position))))),
      );
      if (stale || (observing && snapshot.value !== intent.kind)) {
        retain(intent);
        throw new Error(m.reaction_unavailable());
      }
      unresolved.current = null;
      flushSync(() => {
        setRecovery(null);
        setFailed(null);
        setResolved({ snapshot, sourceCounts: controlled.current.counts, sourceValue: controlled.current.value });
      });
      try {
        if (current()) await onMutation?.(snapshot.value);
      } catch {
        // The point read has already settled the vote.
      }
      return 'reconciled' as const;
    }
    try {
      await onMutation?.(intent.kind);
    } catch (error) {
      if (current()) {
        intent.phase = 'read';
        retain(intent);
        throw error;
      }
    }
    if (!current()) return;
  }

  async function onChange(kind: ReactionKind | null) {
    if (!canStart || !current() || discarded || generation !== epoch.current || unresolved.current) return;
    if (kind !== null && (!isEnabledContentVote(kind) || (allowedKinds && !allowedKinds.includes(kind)))) return;
    const commandId = crypto.randomUUID();
    const focus = keyboardFocus.current;
    if (focus?.stage === 'selection') {
      if (focus.generation === generation && focus.element === document.activeElement) focus.commandId = commandId;
      else keyboardFocus.current = null;
    }
    const intent: Intent = {
      kind,
      commandId,
      phase: 'write',
      data: Object.freeze({
        target: target.kind,
        id: target.id,
        kind,
        ...(expectedReader ? { expectedReader } : {}),
      }),
      headers: Object.freeze({ ...headers, 'Idempotency-Key': commandId }),
      send: preparedTransport?.change ?? changeReaction,
      read: preparedTransport?.read ?? readReaction,
    };
    commandRecovery?.start({
      key: commandId,
      reader: expectedReader,
      credential: csrfToken,
      retry: () =>
        intent.phase === 'read'
          ? Promise.resolve({ ok: true })
          : intent.send({ data: intent.data, headers: intent.headers }),
    });
    return submit(intent, false);
  }

  async function retry(intent: Intent) {
    if (!current() || unresolved.current !== intent || retrying.current) return;
    const focus = keyboardFocus.current;
    const keyboardRetry =
      focus?.stage === 'retry' &&
      focus.generation === generation &&
      focus.commandId === intent.commandId &&
      focus.element === retryButton.current &&
      focus.element === document.activeElement;
    if (keyboardRetry && focus && focusBoundary.current) {
      focus.element = focusBoundary.current;
      focus.stage = 'retrying';
      focus.element.focus();
    }
    retrying.current = true;
    setRecovering(true);
    try {
      await submit(intent, true);
    } catch {
      // The retained command and failure remain available for explicit recovery.
    } finally {
      retrying.current = false;
      if (current()) {
        flushSync(() => setRecovering(false));
        if (
          keyboardRetry &&
          focus &&
          keyboardFocus.current === focus &&
          focus.stage === 'retrying' &&
          focus.element === focusBoundary.current &&
          focus.element === document.activeElement
        ) {
          if (unresolved.current === intent && current() && retryButton.current) {
            focus.element = retryButton.current;
            focus.generation = epoch.current;
            focus.stage = 'retry';
            focus.element.focus();
          } else keyboardFocus.current = null;
        }
      }
    }
  }

  function noteKeyboardActivation(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const button = (event.target as HTMLElement).closest('button');
    if (!button || button === retryButton.current) return;
    keyboardFocus.current = { commandId: null, element: button, generation, stage: 'selection' };
  }

  const displayLocale = locale ?? getLocale();
  const options = { locale: displayLocale as Locale };
  const labels = reactionLabels(failed, displayLocale);
  const selection = resolved ? resolved.snapshot.value : value;
  return (
    // This labelled group is the stable keyboard target while recovery controls are disabled for reconciliation.
    <div
      ref={focusBoundary}
      role="group"
      aria-label={labels.reactions}
      tabIndex={-1}
      className="flex min-w-0 flex-wrap items-center gap-2"
      aria-busy={recovering}
      data-reaction-source={preparedTransport ? 'prepared' : undefined}
      onKeyDownCapture={noteKeyboardActivation}
    >
      <Reactions
        key={generation}
        queueChanges={queueChanges}
        counts={privateSlotOnly ? unavailableCounts : (resolved?.snapshot.counts ?? counts)}
        completeCounts={completeCounts}
        disabled={disabled || !canStart || discarded || recovery !== null || recovering}
        {...(allowedKinds ? { allowedKinds } : {})}
        kinds={target.kind === 'subject' && !allowedKinds ? subjectReactionKinds : ENABLED_CONTENT_VOTES}
        labels={labels}
        locale={displayLocale}
        presentation={target.kind === 'subject' && !allowedKinds ? 'chips' : 'vote'}
        readOnly={readOnly}
        optimistic={optimistic}
        onChange={onChange}
        value={selection}
        {...(signedIn || readOnly || signInAllowed === false ? {} : { signInHref: websiteSignInHref(returnTo) })}
      />
      {readOnly && selection && (target.kind === 'subject' || isEnabledContentVote(selection)) ? (
        <p className="text-sm text-muted-foreground">
          {m.subject_community_your_reaction({ reaction: labels[selection] }, options)}
        </p>
      ) : null}
      {recovery && !commandRecovery ? (
        <>
          <span role="status">{failed}</span>
          <Button
            className="ui-control-sm"
            ref={retryButton}
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || recovering}
            onClick={() => void retry(recovery)}
          >
            {m.editorial_retry()}
          </Button>
          {allowDiscard ? (
            <Button
              className="ui-control-sm"
              type="button"
              variant="ghost"
              size="sm"
              disabled={recovering}
              onClick={() => {
                if (retrying.current) return;
                unresolved.current = null;
                epoch.current++;
                setDiscarded(true);
                setRecovery(null);
                setFailed(null);
                onDiscard?.();
                if (current()) void onMutation?.(value);
              }}
            >
              {m.reaction_discard()}
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

import { useRouter } from '@tanstack/react-router';
import { BookMarkedIcon } from 'lucide-react';
import { QueryClientContext } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  type SyntheticEvent,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { postCommandSessionSource } from './post-command-lifetime';
import { threadLocation, threadSearch } from './thread-href';
import { ThreadUnreadProvider } from './thread-unread';
import type { DiscussionPosition, PositionIntent, PositionResult } from './thread-reading-position-request';

type State =
  | { kind: 'ready'; position: DiscussionPosition; notice?: 'saved' | 'cleared' | 'changed' | 'checking' }
  | { kind: 'loading' | 'denied' }
  | { kind: 'unavailable'; resume: boolean }
  | { kind: 'uncertain'; intent: PositionIntent };
type Controls = Readonly<{
  state: State;
  isCurrent(): boolean;
  resume(href: string): void;
  save(postId: string): void;
  clear(): void;
  retry(): void;
}>;

function samePosition(left: DiscussionPosition, right: DiscussionPosition) {
  return left.state === 'saved' ? right.state === 'saved' && left.postId === right.postId : left.state === right.state;
}

const PositionContext = createContext<Controls | null>(null);

type LocalJump = (postId: string) => boolean;
const CurrentPostJump = createContext<{ current: LocalJump | null } | null>(null);

/** Reopening the same exact URL may not cause another routed arrival. Use the live branch list instead. */
export function useCurrentPostJump(jump: LocalJump) {
  const target = useContext(CurrentPostJump);
  useLayoutEffect(() => {
    if (!target) return;
    target.current = jump;
    return () => {
      if (target.current === jump) target.current = null;
    };
  }, [target, jump]);
}

export function DiscussionPositionProvider({
  threadId,
  viewerId,
  admitted,
  visitKey,
  isCurrent,
  children,
}: {
  threadId: string;
  viewerId: string | null | undefined;
  admitted: boolean;
  visitKey: string;
  isCurrent(): boolean;
  children: ReactNode;
}) {
  const router = useRouter({ warn: false });
  const localJump = useRef<LocalJump | null>(null);
  const queryClient = useContext(QueryClientContext);
  const source = postCommandSessionSource(queryClient);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const session = source.read();
  const csrfToken = session?.csrfToken;
  const ready = admitted && viewerId && session?.state === 'signed-in' && session.subject === viewerId && csrfToken;
  const owner = useMemo(
    () => (ready && viewerId && csrfToken ? { threadId, viewerId, csrfToken } : null),
    [ready, threadId, viewerId, csrfToken, revision, visitKey, source],
  );
  const [observation, setObservation] = useState<{ owner: typeof owner; state: State }>();
  const state: State = observation && observation.owner === owner ? observation.state : { kind: 'loading' };
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(false);

  // Old callbacks may not dispatch with replaced credentials or restore retired results.
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, [owner]);

  useEffect(() => {
    void load();
  }, [owner]);

  function usable() {
    return mounted.current && owner === currentOwner.current && revision === source.snapshot() && current.current();
  }

  async function load(
    intent?: PositionIntent,
    jump?: { href: string; from: string; expected: DiscussionPosition; focus: Element | null },
  ) {
    if (!owner || active.current || !usable()) return;
    const { threadId, viewerId, csrfToken } = owner;
    const attempt = new AbortController();
    active.current = attempt;
    const setState = (state: State) => setObservation({ owner, state });
    setState(jump ? { kind: 'ready', position: jump.expected, notice: 'checking' } : { kind: 'loading' });
    const stillCurrent = () => active.current === attempt && usable();

    async function request(operation?: PositionIntent): Promise<PositionResult> {
      try {
        const { accessDiscussionPosition } = await import('./thread-reading-position-transport');
        if (!stillCurrent()) return { kind: 'denied' };
        return await accessDiscussionPosition({
          data: { threadId, viewerId, ...(operation ? { intent: operation } : {}) },
          headers: { 'X-CSRF-Token': csrfToken },
          signal: attempt.signal,
        });
      } catch {
        return { kind: operation ? 'uncertain' : 'unavailable' };
      }
    }

    try {
      const first = await request(intent);
      if (!stillCurrent()) return;
      // A rate-limited retry cannot tell us whether the original save or clear was applied.
      const retry = state.kind === 'uncertain' && state.intent === intent;
      if (intent && (first.kind === 'uncertain' || (retry && first.kind === 'unavailable')))
        return setState({ kind: 'uncertain', intent });
      const confirmed = intent && first.kind === 'confirmed' ? intent : undefined;
      const result = confirmed ? await request() : first;
      if (!stillCurrent()) return;
      if (result.kind === 'ready') {
        const position = result.position;
        if (jump) {
          const unchanged = samePosition(jump.expected, position);
          setState(unchanged ? { kind: 'ready', position } : { kind: 'ready', position, notice: 'changed' });
          // Never silently redirect a reader to a different post or to the opening.
          if (unchanged && window.location.href === jump.from && document.activeElement === jump.focus) {
            if (
              router &&
              position.state === 'saved' &&
              threadSearch(router.state.location.search).post === position.postId &&
              localJump.current?.(position.postId)
            )
              return;
            // Use the same departure checks as paging when the reader has an unsent reply.
            if (router) void router.navigate({ href: jump.href });
            else window.location.assign(jump.href);
          }
        } else if (confirmed) {
          const expected: DiscussionPosition = confirmed.postId
            ? { state: 'saved', postId: confirmed.postId }
            : { state: 'none' };
          const notice = expected.state === 'saved' ? 'saved' : 'cleared';
          setState({ kind: 'ready', position, notice: samePosition(expected, position) ? notice : 'changed' });
        } else {
          setState({ kind: 'ready', position });
        }
      } else {
        setState(
          result.kind === 'denied'
            ? { kind: 'denied' }
            : { kind: 'unavailable', resume: !!jump || (state.kind === 'unavailable' && state.resume) },
        );
      }
    } finally {
      if (active.current === attempt) active.current = null;
    }
  }

  function write(postId: string | null) {
    if (state.kind !== 'ready') return;
    void load({ postId, idempotencyKey: crypto.randomUUID() });
  }

  return (
    <PositionContext.Provider
      value={
        owner
          ? {
              state,
              isCurrent: usable,
              resume: (href) => {
                if (state.kind === 'ready' && state.position.state !== 'none')
                  void load(undefined, {
                    href,
                    from: window.location.href,
                    expected: state.position,
                    focus: document.activeElement,
                  });
              },
              save: write,
              clear: () => write(null),
              retry: () => void load(state.kind === 'uncertain' ? state.intent : undefined),
            }
          : null
      }
    >
      <ThreadUnreadProvider owner={owner} isCurrent={usable}>
        <CurrentPostJump.Provider value={localJump}>{children}</CurrentPostJump.Provider>
      </ThreadUnreadProvider>
    </PositionContext.Provider>
  );
}

export function SavedPostMarker({ postId }: { postId: string }) {
  const position = useContext(PositionContext);
  if (
    position?.state.kind !== 'ready' ||
    position.state.position.state !== 'saved' ||
    position.state.position.postId !== postId
  )
    return null;
  return (
    <p
      data-slot="saved-reading-position"
      className="mb-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
    >
      <BookMarkedIcon className="size-3.5" aria-hidden="true" />
      {m.thread_reading_position_saved()}
    </p>
  );
}

export function SaveDiscussionPosition({ postId }: { postId: string }) {
  const position = useContext(PositionContext);
  if (!position || position.state.kind === 'denied') return null;
  return <PositionAction position={position} postId={postId} />;
}

export function DiscussionPositionEntry({
  thread,
  placeReturn,
  pollReturn,
  subjectReturn,
  heading = false,
}: {
  thread: { id: string; title: string | null };
  placeReturn: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
  heading?: boolean;
}) {
  const position = useContext(PositionContext);
  if (!position || position.state.kind === 'denied') return null;
  const state = position.state;
  const saved = state.kind === 'ready' && state.position.state !== 'none' ? state.position : null;
  const href = threadLocation(
    getLocale(),
    thread,
    undefined,
    saved?.state === 'saved' ? saved.postId : undefined,
    undefined,
    placeReturn,
    pollReturn,
    subjectReturn,
  );
  const notice = state.kind === 'ready' ? state.notice : undefined;
  const checking = notice === 'checking';
  const guard = (event: SyntheticEvent<HTMLAnchorElement>) => {
    if (checking || !position.isCurrent()) event.preventDefault();
  };
  const unsettled = state.kind === 'uncertain' || state.kind === 'unavailable';
  // A passive lookup problem belongs in Discussion controls. A failed Resume stays at its trigger.
  const lost = saved?.state === 'restart';
  const clearPending = state.kind === 'uncertain' && state.intent.postId === null;
  if (
    heading &&
    !saved &&
    notice !== 'changed' &&
    notice !== 'cleared' &&
    !clearPending &&
    !(state.kind === 'unavailable' && state.resume)
  )
    return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-slot="discussion-position">
      {saved ? (
        <>
          {heading && lost ? (
            <span role="status" className="text-sm">
              {m.thread_reading_position_missing()}
            </span>
          ) : (
            <a
              className="ui-touch-target inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline"
              href={href}
              aria-disabled={checking}
              onAuxClick={guard}
              onContextMenu={guard}
              onDragStart={guard}
              onClick={(event) => {
                guard(event);
                if (
                  event.defaultPrevented ||
                  event.button !== 0 ||
                  event.altKey ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey
                )
                  return;
                event.preventDefault();
                position.resume(href);
              }}
            >
              <BookMarkedIcon className="size-4" aria-hidden="true" />
              {saved.state === 'saved' ? m.thread_reading_position_resume() : m.thread_reading_position_restart()}
            </a>
          )}
          {!heading || lost ? (
            <Button
              className="ui-control-sm"
              type="button"
              variant="ghost"
              size="sm"
              disabled={checking}
              onClick={position.clear}
            >
              {m.thread_reading_position_clear()}
            </Button>
          ) : null}
        </>
      ) : null}
      {unsettled ? <PositionAction position={position} /> : null}
      {(notice && !(heading && notice === 'saved')) || (!heading && lost) ? (
        <span role="status" className="text-sm">
          {notice === 'checking' && m.thread_reading_position_checking()}
          {!heading && !checking && lost && m.thread_reading_position_missing()}
          {notice === 'changed' && !saved && m.thread_reading_position_cleared()}
          {notice === 'changed' && saved?.state === 'saved' && m.thread_reading_position_changed()}
          {notice === 'saved' && m.thread_reading_position_saved()}
          {notice === 'cleared' && m.thread_reading_position_cleared()}
        </span>
      ) : null}
    </div>
  );
}

function PositionAction({ position, postId = null }: { position: Controls; postId?: string | null }) {
  const { state } = position;
  // A retry is a write with the original target. Never offer it on a different post.
  if (state.kind === 'uncertain' && postId !== state.intent.postId)
    return (
      <span role="status" className="text-sm">
        {m.thread_reading_position_elsewhere()}
      </span>
    );
  const retry = state.kind === 'uncertain' || state.kind === 'unavailable';
  const saved = state.kind === 'ready' && state.position.state === 'saved' && state.position.postId === postId;
  return (
    <>
      <span role="status" className="text-sm empty:hidden">
        {state.kind === 'uncertain'
          ? m.thread_reading_position_unconfirmed()
          : state.kind === 'unavailable'
            ? m.thread_reading_position_unavailable()
            : null}
        {saved ? <span className="sr-only">{m.thread_reading_position_saved()}</span> : null}
      </span>
      <Button
        className="ui-control-sm max-w-full whitespace-normal text-start"
        type="button"
        variant="ghost"
        size="sm"
        focusableWhenDisabled
        disabled={!retry && (state.kind !== 'ready' || state.notice === 'checking' || saved)}
        onClick={() => {
          if (retry) position.retry();
          else if (postId && !saved) position.save(postId);
        }}
      >
        <BookMarkedIcon aria-hidden="true" className="size-4" />
        {state.kind === 'uncertain'
          ? m.thread_watch_retry_exact()
          : state.kind === 'unavailable'
            ? m.changes_retry()
            : saved
              ? m.thread_reading_position_saved()
              : m.thread_reading_position_save()}
      </Button>
    </>
  );
}

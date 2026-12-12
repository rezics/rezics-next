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
import { threadLocation } from './thread-href';
import { ThreadUnreadProvider } from './thread-unread';
import type { DiscussionPosition, PositionIntent, PositionResult } from './thread-reading-position-request';

type State =
  | { kind: 'ready'; position: DiscussionPosition; notice?: 'saved' | 'cleared' | 'changed' | 'checking' }
  | { kind: 'loading' | 'denied' | 'unavailable' }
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

  async function load(intent?: PositionIntent, jump?: { href: string; from: string; expected: DiscussionPosition }) {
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
          if (unchanged && window.location.href === jump.from) window.location.assign(jump.href);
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
        setState({ kind: result.kind === 'denied' ? 'denied' : 'unavailable' });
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
                  void load(undefined, { href, from: window.location.href, expected: state.position });
              },
              save: write,
              clear: () => write(null),
              retry: () => void load(state.kind === 'uncertain' ? state.intent : undefined),
            }
          : null
      }
    >
      <ThreadUnreadProvider owner={owner} isCurrent={usable}>
        {children}
      </ThreadUnreadProvider>
    </PositionContext.Provider>
  );
}

export function SaveDiscussionPosition({ postId }: { postId: string }) {
  const position = useContext(PositionContext);
  if (!position || position.state.kind === 'denied') return null;
  const saved =
    position.state.kind === 'ready' &&
    position.state.position.state === 'saved' &&
    position.state.position.postId === postId;
  if (position.state.kind === 'unavailable' || position.state.kind === 'uncertain') {
    return <PositionRetry position={position} />;
  }
  return (
    <Button
      className="ui-control-sm"
      type="button"
      variant="ghost"
      size="sm"
      disabled={position.state.kind !== 'ready' || position.state.notice === 'checking' || saved}
      onClick={() => position.save(postId)}
    >
      {saved ? m.thread_reading_position_saved() : m.thread_reading_position_save()}
    </Button>
  );
}

export function DiscussionPositionEntry({
  thread,
  placeReturn,
  pollReturn,
  subjectReturn,
}: {
  thread: { id: string; title: string | null };
  placeReturn: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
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
  return (
    <div className="flex flex-wrap items-center gap-2" data-slot="discussion-position">
      {saved ? (
        <>
          <a
            className="inline-flex rounded-sm px-2 py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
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
            {saved.state === 'saved' ? m.thread_reading_position_resume() : m.thread_reading_position_restart()}
          </a>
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
        </>
      ) : null}
      {unsettled ? <PositionRetry position={position} /> : null}
      {notice || saved?.state === 'restart' ? (
        <span role="status" className="text-sm">
          {notice === 'checking' && m.thread_reading_position_checking()}
          {!checking && saved?.state === 'restart' && m.thread_reading_position_missing()}
          {notice === 'changed' && !saved && m.thread_reading_position_cleared()}
          {notice === 'changed' && saved?.state === 'saved' && m.thread_reading_position_changed()}
          {notice === 'saved' && m.thread_reading_position_saved()}
          {notice === 'cleared' && m.thread_reading_position_cleared()}
        </span>
      ) : null}
    </div>
  );
}

function PositionRetry({ position }: { position: Controls }) {
  return (
    <>
      <span role="status" className="text-sm">
        {m.thread_reading_position_unavailable()}
      </span>
      <Button className="ui-control-sm" type="button" variant="ghost" size="sm" onClick={position.retry}>
        {position.state.kind === 'uncertain' ? m.thread_watch_retry_exact() : m.changes_retry()}
      </Button>
    </>
  );
}

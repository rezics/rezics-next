import type { SubjectBoard } from '@rezics/document';
import type { ReplyQuoteReceiver } from '../reply-quote-blocks';
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { exactRevisionHref } from '../exact-revision-href';
import { boardFragment, type BoardIntent } from './board-source';

type Arrival = {
  occurrenceId: string;
  action: BoardIntent['action'];
  register: (node: HTMLDivElement | null) => void;
};

const PersonalRanking = lazy(() =>
  import('./participation').then(({ PersonalRanking }) => ({ default: PersonalRanking })),
);

type Visit = { original: SubjectBoard; occurrenceId: string; revisionId: string; reader: unknown };
const Target = createContext<{
  arrival?: Arrival | undefined;
  start?: ((original: SubjectBoard, occurrenceId: string) => void) | undefined;
  active?: { occurrenceId: string; attach: (button: HTMLButtonElement | null) => void } | undefined;
} | null>(null);

export function useBoardArrival(occurrenceId: string) {
  const target = useContext(Target);
  return {
    target: target?.arrival?.occurrenceId === occurrenceId ? target.arrival : undefined,
    start: target?.start,
    trigger: target?.active?.occurrenceId === occurrenceId ? target.active.attach : undefined,
  };
}

/** The regular Post arrival owns scrolling and cancellation in a live discussion. */
export function boardArrivalTarget(post: HTMLElement) {
  const node = post.querySelector<HTMLElement>('[data-board-arrival]');
  return (
    node?.querySelector<HTMLElement>('[data-board-continue]') ??
    node ??
    post.querySelector<HTMLElement>('[data-board-notice]') ??
    undefined
  );
}

/** Only a mounted, disclosed board can answer the link. Never inspect a concealed branch to locate it. */
export function BoardArrival({
  postId,
  threadId,
  revisionId,
  intent,
  children,
  historical = false,
  reader,
  reply,
}: {
  historical?: boolean;
  reader?: unknown;
  reply?: ReplyQuoteReceiver | undefined;
  postId: string;
  threadId: string;
  revisionId: string | undefined;
  intent: BoardIntent | undefined;
  children: ReactNode;
}) {
  // The static renderer can replace every board on a redraw. Keep an answer for the same
  // disclosed occurrence, retiring it if the trigger disappears or the reader changes.
  const [visit, setVisit] = useState<Visit | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const attach = useCallback((button: HTMLButtonElement | null) => {
    opener.current = button;
    if (!button)
      queueMicrotask(() => {
        if (!opener.current) setVisit(null);
      });
  }, []);
  const active = visit && reply && visit.reader === reader && visit.revisionId === revisionId ? visit : null;
  if (visit && !active) setVisit(null);
  const mounted = useRef<HTMLDivElement | null>(null);
  const [found, setFound] = useState<boolean>();
  const refocus = useRef(false);
  const register = useCallback((node: HTMLDivElement | null) => {
    // The static document renderer recreates extension nodes when its inputs change.
    // Transfer only focus that was still on the returning board at detach.
    if (!node && mounted.current) {
      const active = mounted.current.ownerDocument.activeElement;
      refocus.current =
        active === mounted.current || (!!active && active === mounted.current.querySelector('[data-board-continue]'));
      if (refocus.current)
        queueMicrotask(() => {
          refocus.current = false;
        });
    }
    mounted.current = node;
    setFound(!!node);
    if (node && refocus.current) {
      refocus.current = false;
      if (
        node.ownerDocument.activeElement === node.ownerDocument.body &&
        !node.closest('[hidden],[inert],[aria-hidden="true"]')
      ) {
        const target = node.querySelector<HTMLElement>('[data-board-continue]') ?? node;
        target.focus({ preventScroll: true });
        target.scrollIntoView?.({ block: 'nearest' });
      }
    }
  }, []);
  const notice = useRef<HTMLDivElement>(null);
  const changed = intent && intent.revisionId !== revisionId;
  const occurrenceId = intent?.occurrenceId;
  const visited = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!intent) {
      visited.current = undefined;
      return;
    }
    const key = JSON.stringify([postId, revisionId, intent.revisionId, occurrenceId, intent.action]);
    if (visited.current === key) return;
    // Ref registration commits before paint. Don't take focus back after the reader moves on.
    const node = mounted.current;
    if (!changed && !node && !notice.current) {
      setFound(false);
      return;
    }
    if (!historical) return;
    const target = node && !changed ? node : notice.current;
    if (!target?.isConnected || target.closest('[hidden],[inert],[aria-hidden="true"]')) return;
    const active = target.ownerDocument.activeElement;
    if (
      active &&
      active !== target.ownerDocument.body &&
      active !== target.closest('main') &&
      active.id !== 'post-' + postId
    )
      return;
    visited.current = key;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'start' });
  }, [historical, found, changed, intent, occurrenceId, postId, revisionId]);

  return (
    <Target.Provider
      value={{
        arrival: occurrenceId && !changed ? { occurrenceId, register, action: intent?.action } : undefined,
        start:
          reply && revisionId
            ? (original, id) => setVisit({ original, occurrenceId: id, reader, revisionId })
            : undefined,
        active: active ? { occurrenceId: active.occurrenceId, attach } : undefined,
      }}
    >
      {intent && (changed || found === false) ? (
        <div ref={notice} data-board-notice="" role="status" tabIndex={-1} className="scroll-mt-24 text-sm">
          {changed ? (
            <>
              {m.board_rerank_changed()}{' '}
              <a
                className="inline-flex ui-control items-center underline"
                href={
                  exactRevisionHref({ postId, revisionId: intent.revisionId }, getLocale()) +
                  boardFragment({ occurrenceId: intent.occurrenceId, threadId })
                }
              >
                {m.board_rerank_source()}
              </a>
            </>
          ) : (
            m.board_rerank_unavailable()
          )}
        </div>
      ) : null}
      {children}
      {active && reply ? (
        <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
          <PersonalRanking
            original={active.original}
            opener={opener}
            close={() => setVisit(null)}
            add={(board) =>
              reply({
                href: location.origin + exactRevisionHref({ postId, revisionId: active.revisionId }, getLocale()),
                board,
                occurrenceId: active.occurrenceId,
                threadId,
              })
            }
          />
        </Suspense>
      ) : null}
    </Target.Provider>
  );
}

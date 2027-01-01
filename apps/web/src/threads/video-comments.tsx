import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useQueryClient } from '@tanstack/react-query';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { Button } from '@rezics/ui/shadcn/button';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ContextType,
} from 'react';
import { PageSort } from '../features/feed/page-sort';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../search/visited-pages';
import { AccountActionDialog } from '../session/account-action-dialog';
import { csrfHeaders } from '../session/browser-state';
import { useSession } from '../session/query';
import { PhoneBarRef } from '../shell/page-content';
import { publishVideoComment } from './actions';
import { AuthoringDepartureProvider, useAuthoringDeparture } from './authoring-departure';
import { CommentTimeLink } from './comment-time-link';
import { draftFetch, PostComposer } from './composer';
import { useDiscussionForm } from './discussion-form';
import { postCommandSessionSource } from './post-command-lifetime';
import { ReplyEntry } from './reply-entry';
import { threadLocation } from './thread-href';
import { CommentBranch, CommentOpening } from './video-comment-branch';
import { readVideoComments, type CommentWindow } from './video-comment-read';

type Props = {
  subjectId: string;
  placeId: string;
  title: string;
  locale: string;
  incarnation: string;
  readerId?: string | null | undefined;
  returnTo?: string | undefined;
  timeLink?: ContextType<typeof CommentTimeLink>;
};

type Visit = Props & { viewerId: string | null; current: () => boolean; returnTo: string };

export function VideoCommentList(props: Props) {
  const session = useSession();
  const source = postCommandSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  if (session.state === 'unknown') return null;
  const viewerId = session.state === 'signed-in' ? (session.subject ?? null) : null;
  if ((session.state !== 'signed-out' && !viewerId) || (props.readerId != null && viewerId !== props.readerId))
    return <p role="status">{m.video_comments_unavailable()}</p>;
  const key = JSON.stringify([props.subjectId, props.placeId, props.incarnation, props.locale, revision, viewerId]);
  const href =
    props.returnTo ?? (typeof window !== 'undefined' ? window.location.pathname + window.location.search : '');
  return (
    <CommentTimeLink.Provider value={props.timeLink}>
      <AuthoringDepartureProvider key={key} sessionBound="subject">
        <Comments
          {...props}
          viewerId={viewerId}
          current={() => source.snapshot() === revision && getLocale() === props.locale}
          returnTo={href.split('#')[0] + '#video-comments'}
        />
      </AuthoringDepartureProvider>
    </CommentTimeLink.Provider>
  );
}

const receiptReadLimit = 5;
type Selection = { id: string; reply: boolean };
type Position = { cursor: string | undefined; trail: PageTrail; order: 'new' | 'oldest' };
const start = (order: Position['order']): Position => ({ order, cursor: undefined, trail: startTrail(undefined) });

function Comments(props: Visit) {
  const { subjectId, placeId, title, viewerId, returnTo } = props;
  const client = useQueryClient();
  const [position, setPosition] = useState(() => start('new'));
  const [page, setPage] = useState<CommentWindow>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, select] = useState<Selection>();
  const stale = useRef(false);
  const [published, receipt] = useState<string>();
  const [checks, setChecks] = useState<number>();
  const observation = useRef<AbortController | null>(null);
  const [generation, replace] = useState(0);
  const [writing, setWriting] = useState(false);
  const [locked, lock] = useState(false);
  const [focus, requestFocus] = useState(0);
  const [draft, setDraft] = useState(false);
  const [intent, setIntent] = useState(() => crypto.randomUUID());
  const mounted = useRef(false);
  const request = useRef<AbortController | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [replyBar, setReplyBar] = useState<HTMLElement | null>(null);
  const register = useContext(PhoneBarRef);
  const phone = useIsMobile();
  const { requestNavigation } = useAuthoringDeparture(false, false, 'comment-branches');
  const current = () => mounted.current && props.current();
  const guest = !viewerId && page?.create === 'sign-in';
  const allowed = !!viewerId && page?.create === 'allowed';
  const form = useDiscussionForm({
    realmId: focus > 0 && allowed ? placeId : null,
    accountId: viewerId ?? '',
    returnTo,
    current,
    protectedRealm: page?.protectedRealm ?? false,
    disabled: locked,
  });
  useLayoutEffect(() => {
    if (!phone || !register) return;
    register(replyBar ?? bar.current);
    return () => register(null);
  }, [phone, register, replyBar, guest, allowed]);

  function read(target: Position, signal: AbortSignal) {
    return readVideoComments({
      data: {
        subjectId,
        placeId,
        viewerId,
        sort: target.order === 'new' ? 'newest' : 'oldest',
        ...(target.cursor ? { cursor: target.cursor } : {}),
      },
      signal,
    });
  }

  function stopFollowing() {
    observation.current?.abort();
    observation.current = null;
    setChecks(undefined);
  }

  // A receipt can outlive the newest range. A background read never opens, closes or remounts a branch.
  const following = !!published && checks !== undefined && checks < receiptReadLimit && !failed && !writing;
  useVisibleRead(checks, following && !busy ? 1_000 * 2 ** (checks ?? 0) : null, () => {
    if (
      !published ||
      checks === undefined ||
      !current() ||
      stale.current ||
      position.cursor ||
      position.order !== 'new'
    )
      return;
    const attempt = new AbortController();
    observation.current = attempt;
    const valid = () => !attempt.signal.aborted && current() && !stale.current;
    void read(position, attempt.signal).then(
      (result) => {
        if (!valid()) return;
        if (result.viewerId !== viewerId) return stopFollowing();
        if (!result.threads.some((thread) => thread.id === published)) {
          setChecks(checks + 1);
          return;
        }
        setPage(result);
        receipt(undefined);
        stopFollowing();
      },
      () => {
        if (valid()) setChecks(receiptReadLimit);
      },
    );
  });

  async function load(target: Position, move = false, selection?: Selection) {
    if (!current()) return;
    stopFollowing();
    request.current?.abort();
    const attempt = new AbortController();
    request.current = attempt;
    setBusy(true);
    setFailed(false);
    try {
      const result = await read(target, attempt.signal);
      if (attempt.signal.aborted || !current() || result.viewerId !== viewerId) return;
      stale.current = false;
      setPage(result);
      replace((previous) => previous + 1);
      receipt((id) => (result.threads.some((thread) => thread.id === id) ? undefined : id));
      setPosition(target);
      const first = result.threads.find((thread) => {
        const comments = thread.card.comments;
        return comments.state === 'current'
          ? comments.count.value > 0
          : thread.activity && thread.activity.replyStatus !== 'no-replies';
      });
      select(
        selection && result.threads.some((item) => item.id === selection.id)
          ? selection
          : first
            ? { id: first.id, reply: false }
            : undefined,
      );
      if (move && heading.current) {
        heading.current.focus({ preventScroll: true });
        heading.current.scrollIntoView({ block: 'nearest' });
      }
    } catch {
      if (!attempt.signal.aborted && current()) setFailed(true);
    } finally {
      if (!attempt.signal.aborted && current()) setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    void load(position);
    return () => {
      mounted.current = false;
      observation.current?.abort();
      request.current?.abort();
    };
  }, []);

  function resetEditor() {
    lock(false);
    setDraft(false);
    setWriting(false);
    requestFocus(0);
    setIntent(crypto.randomUUID());
  }
  function leave(next: () => void) {
    stopFollowing();
    requestNavigation(() => {
      if (!current()) return;
      resetEditor();
      next();
    });
  }

  function expand(selection: Selection) {
    // Never reveal a pre-edit or pre-erasure opening when a refreshed branch closes.
    leave(() => (stale.current ? void load(position, false, selection) : select(selection)));
  }
  const entry = (
    <ReplyEntry
      ref={trigger}
      aria-expanded={guest ? undefined : false}
      onClick={
        guest
          ? undefined
          : () => {
              if (!current()) return;
              stopFollowing();
              requestFocus((previous) => previous + 1);
              setWriting(true);
            }
      }
    >
      {draft ? m.conversation_resume_reply() : m.video_comment_write()}
    </ReplyEntry>
  );
  const inputs = (
    <div
      className="min-w-0 flex-1"
      ref={bar}
      hidden={!!replyBar}
      data-reply-dock={phone ? (writing ? 'writing' : 'rest') : undefined}
    >
      {!writing &&
        (guest ? (
          <AccountActionDialog
            action={{ label: m.video_comment_write(), target: title }}
            returnTo={returnTo}
            trigger={entry}
          />
        ) : (
          entry
        ))}
      {focus > 0 && viewerId && (
        <div hidden={!writing}>
          <PostComposer
            key={intent}
            initialKey={intent}
            openingScope={{ placeId, subjectId }}
            boardId={placeId}
            submissionContext={{ subjectId, classification: form.classification }}
            replyContext={form.control}
            recheckClassification={form.classification ? form.recheck : undefined}
            onIntentLockChange={lock}
            canStart={form.ready}
            canSubmit={allowed && !failed}
            accountPreferencesActive={writing}
            replyTargetId={null}
            bodyLabel={m.video_comment_write()}
            destination={title}
            focusRequest={writing ? focus : 0}
            docked={phone}
            onCollapse={(hasDraft) => {
              setDraft(hasDraft);
              setWriting(false);
              requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
            }}
            onSubmit={async ({ body, idempotencyKey, mediaIds, submissionContext }) => {
              if (!current() || !allowed) throw new Error('Comment reader changed');
              const result = await publishVideoComment({
                data: {
                  viewerId,
                  subjectId,
                  placeId,
                  body,
                  idempotencyKey,
                  mediaIds,
                  ...(submissionContext?.classification ? { classification: submissionContext.classification } : {}),
                },
                headers: csrfHeaders(),
                fetch: draftFetch(body),
              });
              return result.ok ? { ok: true, value: result.threadId } : result;
            }}
            onSuccess={(threadId: string) => {
              if (!current()) return;
              resetEditor();
              receipt(threadId);
              // After the sent editor retires, protect any unsent reply before replacing its branch.
              requestAnimationFrame(() => {
                if (!current()) return;
                trigger.current?.focus({ preventScroll: true });
                leave(() => {
                  void load(start('new'));
                  setChecks(0);
                });
              });
            }}
          />
        </div>
      )}
    </div>
  );
  return (
    <section aria-labelledby="video-comment-heading" className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3">
        <h2 id="video-comment-heading" className="me-auto text-lg font-semibold md:sr-only" ref={heading} tabIndex={-1}>
          {m.video_comments_heading()}
        </h2>
        {guest || allowed || focus > 0 ? inputs : null}
        {page && !writing && (page.threads.length > 1 || page.next || position.cursor) ? (
          <PageSort<'oldest' | 'new'>
            order={position.order}
            orders={['new', 'oldest']}
            scope={m.search_sort_label()}
            compact
            onChange={(order) => leave(() => void load(start(order)))}
          />
        ) : null}
      </div>
      {published && !page?.threads.some((item) => item.id === published) && (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
          <a
            href={threadLocation(props.locale, { id: published, title: null })}
            onFocus={stopFollowing}
            className="ui-control inline-flex items-center text-destination"
          >
            {m.video_comment_view_sent()}
          </a>
          {checks === receiptReadLimit && !failed && !busy && !writing && (
            <Button type="button" variant="outline" onClick={() => leave(() => void load(start('new')))}>
              {m.thread_saved_discussions_refresh()}
            </Button>
          )}
        </div>
      )}
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 py-2 text-sm">
          {m.video_comments_unavailable()}
          <Button type="button" variant="outline" onClick={() => leave(() => void load(position))}>
            {m.thread_write_retry()}
          </Button>
        </div>
      )}
      {page && !failed && (
        <>
          <PhoneBarRef.Provider value={setReplyBar}>
            <ol
              key={generation}
              aria-busy={busy}
              inert={busy}
              onFocusCapture={stopFollowing}
              onPointerDownCapture={stopFollowing}
              onKeyDownCapture={stopFollowing}
            >
              {page.threads.map((thread) => {
                const row = {
                  thread,
                  window: page,
                  title,
                  returnTo,
                  current,
                  markStale: () => {
                    stopFollowing();
                    stale.current = true;
                  },
                  onMutation: async () => {
                    stopFollowing();
                    stale.current = true;
                    if (current()) await client.invalidateQueries({ queryKey: ['thread-page', thread.id] });
                    if (current()) await client.invalidateQueries({ queryKey: ['thread-personal', thread.id] });
                  },
                };
                return (
                  <li key={thread.id}>
                    {selected?.id === thread.id ? (
                      <CommentBranch {...row} reply={selected.reply} />
                    ) : (
                      <CommentOpening {...row} expand={(reply) => expand({ id: thread.id, reply })} />
                    )}
                  </li>
                );
              })}
            </ol>
          </PhoneBarRef.Provider>
          {!published && !page.threads.length && !page.next && !position.cursor && (
            <p role="status" className="py-3 text-sm text-muted-foreground">
              {m.video_comments_empty()}
            </p>
          )}
          <VisitedPageNavigation
            current={position.cursor}
            offered={page.next}
            trail={position.trail}
            busy={busy}
            section={m.video_comments_heading()}
            onSelect={(target, movement) =>
              leave(
                () =>
                  void load(
                    {
                      cursor: target,
                      trail: advanceTrail(position.trail, position.cursor, target, movement),
                      order: position.order,
                    },
                    true,
                  ),
              )
            }
          />
        </>
      )}
    </section>
  );
}

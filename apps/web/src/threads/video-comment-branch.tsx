import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { readThreadPage, readThreadPersonal } from './reads';
import { ThreadReadingPost } from './thread-page-view';
import { ThreadReading, type ThreadReadingPage, type ThreadReadingPersonal } from './thread-reading';
import { threadPageViewerMatches } from './thread-page-advice';
import type { CommentWindow } from './video-comment-read';

type Props = {
  thread: CommentWindow['threads'][number];
  window: CommentWindow;
  title: string;
  returnTo: string;
  current: () => boolean;
  markStale: () => void;
  onMutation: () => Promise<void>;
};

/** Resolve exactly the selected opening. A renamed or unrelated discussion cannot replace this branch. */
async function branch({ thread, window: { viewerId }, current }: Props, signal?: AbortSignal) {
  const page = await readThreadPage({
    data: {
      id: thread.id,
      ...(viewerId ? { credentialMode: 'session', expectedReaderSubject: viewerId } : { credentialMode: 'anonymous' }),
    },
    ...(signal ? { signal } : {}),
  });
  if (
    !current() ||
    signal?.aborted ||
    'redirect' in page ||
    !page.composed ||
    !threadPageViewerMatches(page.composed, viewerId) ||
    (page.viewerId ?? null) !== viewerId ||
    page.thread.id !== thread.id ||
    page.thread.firstPost.id !== thread.firstPost.id ||
    page.thread.placeId !== thread.placeId ||
    page.thread.boardId !== thread.boardId ||
    page.thread.kind !== 'discussion' ||
    !('comment' in page.thread && page.thread.comment === true) ||
    page.thread.subjectIds.length !== 1 ||
    page.thread.subjectIds[0] !== thread.subjectIds[0]
  )
    throw new Error('Comment branch unavailable');
  return page;
}

/** One ordinary, composed discussion at a time. The list supplies all other openings in one read. */
export function CommentBranch(props: Props & { reply: boolean }) {
  const {
    thread,
    window: { viewerId },
    current,
    title,
    returnTo,
    reply,
  } = props;
  const [read, setRead] = useState<{ page: ThreadReadingPage; personal: ThreadReadingPersonal | undefined } | null>();
  const [attempt, retry] = useState(0);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const request = new AbortController();
    active.current = request;
    return () => {
      request.abort();
      active.current = null;
    };
  }, [attempt]);
  useEffect(() => {
    const { signal } = active.current!;
    setRead(undefined);
    void Promise.all([
      branch(props, signal),
      viewerId
        ? readThreadPersonal({
            data: { id: thread.id, postIds: [], readReactions: false, readReviewVotes: false },
            signal,
          })
        : undefined,
    ])
      .then(([page, advice]) => {
        if (signal.aborted || !current()) return;
        if (viewerId && (!advice || advice.viewerId !== viewerId)) return setRead(null);
        setRead({ page, personal: advice ? { ...advice, idempotencyKey: crypto.randomUUID() } : undefined });
      })
      .catch(() => {
        if (!signal.aborted && current()) setRead(null);
      });
  }, [attempt]);
  if (read === null)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        {m.thread_post_unavailable()}
        <Button variant="outline" onClick={() => retry(attempt + 1)}>
          {m.thread_post_refresh()}
        </Button>
      </div>
    );
  if (!read)
    return (
      <p role="status" className="py-3 text-sm text-muted-foreground">
        {m.thread_reading_preparing()}
      </p>
    );
  const owner = active.current;
  return (
    <ThreadReading
      page={read.page}
      comment={{ reply, title }}
      Post={ThreadReadingPost}
      readAuthority={owner ?? read}
      pageCallbackRevision={String(attempt)}
      isPageCallbackCurrent={() => current() && !!owner && active.current === owner && !owner.signal.aborted}
      personal={read.personal}
      session={viewerId ? 'signed-in' : 'signed-out'}
      readerSubject={viewerId}
      returnTo={returnTo}
      renderHeader={() => null}
      onMutation={props.onMutation}
      onPageRefresh={() => {
        props.markStale();
        return branch(props, owner?.signal);
      }}
    />
  );
}

export function CommentOpening(props: Props & { expand: (reply: boolean) => void }) {
  const { thread, window: page, expand, returnTo, current } = props;
  const { viewerId } = page;
  const [updated, update] = useState<ThreadReadingPage['posts']['posts'][number]>();
  const post = updated ?? thread.firstPost;
  const { card } = thread;
  const author = card.authors.openingPost;
  const authors =
    card.currentness.authors === 'current' && author.state === 'current' && post.availability === 'available'
      ? { [post.authorId]: { ...author.identity, id: post.authorId } }
      : {};
  const reference = (kind: 'post' | 'thread', id: string) =>
    card.currentness.actions === 'current' && card.actions.state === 'current' && post.availability === 'available'
      ? card.actions.references.find(
          (item) =>
            item.type === 'content.' + kind &&
            item.id === id &&
            item.state === 'current' &&
            (kind === 'thread' || item.sourceRevisionId === post.revisionId),
        )
      : undefined;
  const media =
    !updated &&
    post.availability === 'available' &&
    post.revisionId &&
    post.sha256 &&
    card.currentness.media === 'current' &&
    card.media.state === 'available'
      ? {
          kind: 'ready' as const,
          images: card.media.images,
          documents: [
            {
              pageIndex: 0,
              postId: post.id,
              threadId: thread.id,
              revisionId: post.revisionId,
              sha256: post.sha256,
              mediaIds: post.mediaIds,
            },
          ],
        }
      : undefined;
  const vote = reference('post', post.id);
  const canReact = ['post.set_reaction', 'post.clear_reaction'].every((id) =>
    vote?.operations.some((operation) => operation.operationId === id && operation.state === 'available'),
  );
  const reply = reference('thread', thread.id)?.operations.find((op) => op.operationId === 'post.create')?.state;
  const canReply = reply === card.reply.state && reply === (viewerId ? 'available' : 'sign_in_required');
  const activity = card.comments;
  const replies =
    card.currentness.comments === 'current' && activity.state === 'current' && activity.count.kind === 'exact'
      ? activity.count.value
      : undefined;
  const hasReplies = replies !== undefined ? replies > 0 : thread.activity?.replyStatus !== 'no-replies';
  return (
    <div data-conversation-part="reply" className="min-w-0">
      <ol role="presentation" className="list-none">
        <ThreadReadingPost
          post={post}
          placeId={thread.placeId}
          threadTitle={thread.title}
          anchorId={'post-' + post.id}
          pageIndex={0}
          authors={authors}
          mentions={{}}
          documentMedia={media}
          now={page.now}
          viewerId={viewerId ?? undefined}
          personalReady
          readAuthority={page}
          onChange={(post) => {
            props.markStale();
            update(post);
          }}
          returnTo={returnTo}
          target={{ kind: 'post', id: post.id }}
          reactionFieldsAvailable={card.currentness.reactions === 'current' && 'reactions' in post && !!post.reactions}
          cardViewerId={viewerId}
          reactionViewerAvailable={canReact && 'viewerReaction' in post && post.viewerReaction !== undefined}
          counts={'reactions' in post ? (post.reactions ?? {}) : {}}
          value={'viewerReaction' in post ? (post.viewerReaction ?? null) : null}
          signedIn={!!viewerId}
          verification={page.verification}
          onMutation={props.onMutation}
          onPageRefresh={async () => {
            props.markStale();
            const page = await branch(props);
            if (current()) update(page.thread.firstPost);
            return page;
          }}
          onOpeningPostChange={() => {}}
          replyParents={new Map()}
          replyPending={false}
          replyUnavailable={!canReply}
          guestReplyHref={!viewerId && canReply ? returnTo : undefined}
          onReply={() => expand(true)}
          subjects={[]}
          review={false}
          currentVote={undefined}
        />
      </ol>
      {hasReplies && (
        <Button className="ui-control ms-10" size="sm" variant="ghost" onClick={() => expand(false)}>
          {replies === undefined
            ? m.video_comments_view_replies()
            : replies === 1
              ? m.thread_branch_reply({ count: replies })
              : m.thread_branch_replies({ count: replies })}
        </Button>
      )}
    </div>
  );
}

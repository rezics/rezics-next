import { Button } from '@rezics/ui/shadcn/button';
import { reactionKinds } from '@rezics/ui/reactions';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { observeReactionSession } from './reaction-session';
import { bylineIdentity } from './byline';
import { openingText } from './thread-link-opening';
import { threadPageOperation, threadPageViewerMatches } from './thread-page-advice';
import { readThreadPage } from './reads';
import { ThreadReactions } from './thread-reactions';

type Destination = { thread: string; post?: string };
async function readChapterDiscussion(link: Destination, reader: string | null, signal: AbortSignal) {
  const page = await readThreadPage({
    data: {
      id: link.thread,
      ...(link.post ? { post: link.post } : {}),
      ...(reader
        ? { credentialMode: 'session' as const, expectedReaderSubject: reader }
        : { credentialMode: 'anonymous' as const }),
    },
    signal,
  });
  signal.throwIfAborted();
  if ('redirect' in page || page.linkedPostUnavailable || (page.viewerId ?? null) !== reader) return;
  const { thread, composed } = page;
  const post = link.post ? page.posts.posts.find((item) => item.id === link.post) : thread.firstPost;
  if (
    !composed ||
    !threadPageViewerMatches(composed, reader) ||
    composed.currentness.source !== 'current' ||
    composed.currentness.place !== 'current' ||
    thread.id !== link.thread ||
    thread.kind !== 'discussion' ||
    thread.visibility !== 'published' ||
    thread.availability !== 'available' ||
    !post ||
    post.threadId !== link.thread ||
    post.visibility !== 'published' ||
    post.availability !== 'available'
  )
    return;
  // The opening and replies have different native reaction owners.
  const opening = post.id === thread.firstPost.id;
  const target = opening ? ({ kind: 'thread', id: thread.id } as const) : ({ kind: 'post', id: post.id } as const);
  const source = opening ? thread : post;
  const set = threadPageOperation(composed, target, target.kind + '.set_reaction', post);
  const clear = threadPageOperation(composed, target, target.kind + '.clear_reaction', post);
  const allowed =
    set === 'available' &&
    clear === 'available' &&
    !!reader &&
    'viewerReaction' in source &&
    source.viewerReaction !== undefined;
  const counts = composed.currentness.reactions === 'current' && 'reactions' in source ? source.reactions : undefined;
  const value =
    'viewerReaction' in source ? (reactionKinds.find((kind) => kind === source.viewerReaction) ?? null) : null;
  const author = post.authorId ? page.authors?.[post.authorId] : undefined;
  return {
    title: thread.title,
    text: openingText(post.body).slice(0, 500),
    author: bylineIdentity(author)?.name,
    target,
    counts,
    value,
    allowed,
    signIn: set === 'sign_in_required',
    watermark: composed.reactionsAsOf,
  };
}

/** Mount only when the reader requests a reveal now or at a saved stop. Never fall back to the opening when a named reply disappears. */
export function ChapterReactions({
  link,
  reader,
  returnTo,
  onReady,
}: {
  link: Destination;
  onReady: () => void;
  reader: string | null;
  returnTo: string;
}) {
  const client = useContext(QueryClientContext);
  const observation = useMemo(() => observeReactionSession(client), [client]);
  const version = useSyncExternalStore(observation.subscribe, observation.snapshot, observation.serverSnapshot);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{
    version: number;
    attempt: number;
    source?: Awaited<ReturnType<typeof readChapterDiscussion>>;
  }>();
  const { thread, post } = link;
  useEffect(() => {
    const controller = new AbortController();
    readChapterDiscussion({ thread, ...(post ? { post } : {}) }, reader, controller.signal).then(
      (source) => {
        if (!controller.signal.aborted) setResult({ version, attempt, source });
      },
      () => {
        if (!controller.signal.aborted) setResult({ version, attempt });
      },
    );
    return () => controller.abort();
  }, [thread, post, reader, attempt, version]);
  useEffect(() => {
    if (result && result.version === version && result.attempt === attempt) onReady();
  }, [result, version, attempt, onReady]);
  if (!result || result.version !== version || result.attempt !== attempt)
    return <p role="status">{m.access_loading()}</p>;
  const { source } = result;
  if (!source)
    return (
      <div role="status">
        {link.post ? m.thread_post_unavailable() : m.thread_post_notice_discussion_unavailable()}
        <Button type="button" variant="link" className="ui-control" onClick={() => retry(attempt + 1)}>
          {m.library_collections_retry()}
        </Button>
      </div>
    );
  return (
    <div className="min-w-0 space-y-1 border-s-2 ps-3 text-sm wrap-anywhere">
      <p className="font-medium" dir="auto">
        {source.title || m.threads_untitled()}
      </p>
      {source.author && (
        <p className="text-muted-foreground">
          <bdi>{source.author}</bdi>
        </p>
      )}
      {source.text && (
        <p className="line-clamp-4 whitespace-pre-wrap" dir="auto">
          {source.text}
        </p>
      )}
      {(source.counts || source.allowed) && (
        <ThreadReactions
          target={source.target}
          signedIn={!!reader}
          returnTo={returnTo}
          counts={source.counts ?? {}}
          completeCounts={!!source.counts}
          personalReady={source.allowed || (!reader && source.signIn)}
          signInAllowed={source.signIn}
          value={source.allowed ? source.value : null}
          readAuthority={source}
          queueChanges={false}
          settleWithRead
          optimistic={false}
          sourceWatermark={source.watermark}
          reactionOrigin={{
            key: JSON.stringify([thread, post, version, attempt]),
            reader,
            isCurrent: () => version === observation.snapshot(),
          }}
        />
      )}
    </div>
  );
}

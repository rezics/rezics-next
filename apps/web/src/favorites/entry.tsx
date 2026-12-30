import { useQueries } from '@tanstack/react-query';
import { BookmarkIcon, useBookmark, type BookmarkBatch } from './toggle';
import { useOperationAdmission } from '../kernel/exposure';
import { Bookmark } from 'lucide-react';
import { createContext, useContext, useRef, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { AccountActionDialog } from '../session/account-action-dialog';
import { m } from '../paraglide/messages.js';
import { favoriteBatchLimit } from './contract';
import { AddToCollection } from './save-dialog';
import { favoritesKey, readCurrentFavorites, useFavoriteAdmission } from './current';
import { useFavoritesReader, type FavoritesReader } from './reader';

type FavoriteContext = {
  reader: FavoritesReader;
  threadId: string;
  batchByPost: Map<string | undefined, BookmarkBatch> | undefined;
  isCurrent: () => boolean;
  pageOwner: string;
};

const FavoritesContext = createContext<FavoriteContext | null>(null);

export function ThreadFavoriteProvider({
  children,
  threadId,
  postIds,
  pageReady,
  batchEnabled,
  pageOwner,
  isCurrent,
}: {
  children: ReactNode;
  threadId: string;
  postIds: string[];
  pageReady: boolean;
  batchEnabled: boolean;
  pageOwner: string;
  isCurrent: () => boolean;
}) {
  const { reader } = useFavoritesReader();
  const canRead = useFavoriteAdmission('states') === 'available';
  // A continuous discussion can span several native favorite reads. Keep each request bounded.
  const ids = [...new Set(postIds)];
  const batches: string[][] = [];
  for (let i = 0; i < Math.max(1, ids.length); i += favoriteBatchLimit)
    batches.push(ids.slice(i, i + favoriteBatchLimit));
  const queries = useQueries({
    queries: batches.map((batch) => ({
      queryKey: [...favoritesKey, reader?.id, 'states', pageOwner, threadId, batch],
      enabled: !!reader && canRead && pageReady && batchEnabled,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        readCurrentFavorites(
          reader!,
          { subject: reader!.subject, kind: 'states', target: { family: 'thread', id: threadId }, postIds: batch },
          signal,
        ),
      gcTime: 0,
      retry: false,
      staleTime: 0,
      refetchOnMount: 'always' as const,
      refetchOnWindowFocus: 'always' as const,
      refetchOnReconnect: 'always' as const,
    })),
  });
  // A failed window must stay batched. Only a successful read can establish that a post has no save.
  const batchByPost = batchEnabled ? new Map<string | undefined, BookmarkBatch>() : undefined;
  if (batchByPost) {
    queries.forEach((query, index) => {
      const states = canRead && !query.isError && query.data?.kind === 'states' ? query.data.states : undefined;
      const refresh = {
        refreshing: query.isFetching,
        recheck: () => void query.refetch(),
      };
      if (index === 0) batchByPost.set(undefined, { ...refresh, favorite: states?.favorite });
      for (const postId of batches[index]!) {
        const post = states?.posts.find((entry) => entry.postId === postId);
        batchByPost.set(postId, {
          ...refresh,
          favorite: !states ? undefined : post ? { id: post.favoriteId, audience: post.audience } : null,
        });
      }
    });
  }
  let context: FavoriteContext | null = null;
  if (reader?.current() && pageReady) {
    context = {
      reader,
      threadId,
      batchByPost,
      isCurrent,
      pageOwner,
    };
  }
  return <FavoritesContext.Provider value={context}>{children}</FavoritesContext.Provider>;
}

const threadAction = 'ui-control-sm px-2 sm:px-3';

export function useThreadFavorite(postId?: string) {
  const context = useContext(FavoritesContext);
  if (!context?.reader.csrfToken) return null;
  const batch = context.batchByPost?.get(postId);
  if (context.batchByPost && !batch) return null;
  return {
    threadId: context.threadId,
    key: JSON.stringify([context.reader.id, context.pageOwner, context.threadId, postId]),
    batch,
    current: () => context.reader.current() && context.isCurrent(),
  };
}

export function FavoriteButton({
  postId,
  guestHref,
  source,
}: {
  postId?: string;
  guestHref?: string | undefined;
  source: string;
}) {
  const favorite = useThreadFavorite(postId);
  if (guestHref) {
    const label = m.favorites_save();
    return (
      <AccountActionDialog
        action={{ label, target: source }}
        returnTo={guestHref}
        trigger={
          <Button
            type="button"
            data-slot="thread-save"
            variant="ghost"
            size="sm"
            className={threadAction}
            title={label}
            aria-label={label}
          >
            <Bookmark aria-hidden />
            <span className="hidden sm:inline">{label}</span>
          </Button>
        }
      />
    );
  }
  return favorite ? (
    <ThreadSaveButton
      key={favorite.key}
      placement="thread"
      threadId={favorite.threadId}
      postId={postId}
      batch={favorite.batch}
      source={source}
      current={favorite.current}
    />
  ) : null;
}

type ThreadSaveProps = {
  source: string;
  threadId: string;
  postId?: string | undefined;
  current: () => boolean;
} & ({ placement: 'card'; className: string } | { placement: 'thread'; batch: BookmarkBatch | undefined });

export function ThreadSaveButton(props: ThreadSaveProps) {
  const { threadId, postId, current } = props;
  const target = postId ? { family: 'post' as const, id: postId } : { family: 'thread' as const, id: threadId };
  const card = props.placement === 'card';
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { label, saved, available, disabled, toggle, confirmation } = useBookmark(target, current, {
    triggerRef,
    source: props.source,
    batch: card ? undefined : props.batch,
  });
  const add = useOperationAdmission('collection_member.create', undefined, true) === 'available';
  return (
    <>
      {available && (
        <Button
          ref={triggerRef}
          data-slot={card ? 'feed-save' : 'thread-save'}
          type="button"
          variant="ghost"
          size="sm"
          className={card ? props.className : threadAction}
          title={label}
          aria-label={label}
          aria-pressed={saved}
          aria-disabled={disabled}
          onClick={disabled ? undefined : toggle}
        >
          <BookmarkIcon saved={saved} />
          {saved === undefined && !disabled ? (
            <span className="whitespace-normal">{label}</span>
          ) : (
            !card && <span className="hidden sm:inline">{label}</span>
          )}
        </Button>
      )}
      {confirmation}
      {!card && !postId && add && <AddToCollection compact target={target} source={props.source} current={current} />}
    </>
  );
}

/** Save the Subject itself, independent of the placement or text used to reach its overview. */
export function SubjectSaveButtons({
  id,
  source,
  saveLabel,
  savedLabel,
  className,
  current,
}: {
  id: string;
  source: string;
  saveLabel: string;
  savedLabel: string;
  className: string;
  current: () => boolean;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const target = { family: 'subject', id } as const;
  const bookmark = useBookmark(target, current, { source, triggerRef });
  const collect = useOperationAdmission('collection_member.create', undefined, true) === 'available';
  return (
    <>
      {bookmark.available && (
        <Button
          ref={triggerRef}
          type="button"
          size="sm"
          variant="ghost"
          className={className}
          aria-pressed={bookmark.saved}
          aria-disabled={bookmark.disabled}
          onClick={bookmark.disabled ? undefined : bookmark.toggle}
        >
          <BookmarkIcon saved={bookmark.saved} />
          {bookmark.saved === undefined ? bookmark.label : bookmark.saved ? savedLabel : saveLabel}
        </Button>
      )}
      {bookmark.confirmation}
      {collect && <AddToCollection target={target} source={source} current={current} />}
    </>
  );
}

import { useQueries } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { AccountActionDialog } from '../session/account-action-dialog';
import { m } from '../paraglide/messages.js';
import { favoriteBatchLimit, type FavoriteStates } from './contract';
import { SaveDialog } from './save-dialog';
import {
  favoritesKey,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoritesReader,
  type FavoritesReader,
} from './current';

type FavoriteContext = {
  reader: FavoritesReader;
  threadId: string;
  states: FavoriteStates | null;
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
  const reader = useFavoritesReader();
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
        readCurrentFavorites(reader!, { subject: reader!.subject, kind: 'states', threadId, postIds: batch }, signal),
      gcTime: 0,
      retry: false,
      staleTime: 0,
      refetchOnMount: 'always' as const,
      refetchOnWindowFocus: 'always' as const,
      refetchOnReconnect: 'always' as const,
    })),
  });
  const admitted = queries.flatMap(({ data, isError }) =>
    canRead && batchEnabled && !isError && data?.kind === 'states' && data.states.threadId === threadId
      ? [data.states]
      : [],
  );
  const states = admitted[0] ? { ...admitted[0], posts: admitted.flatMap((batch) => batch.posts) } : null;
  let context: FavoriteContext | null = null;
  if (reader?.current() && pageReady) {
    context = {
      reader,
      threadId,
      states,
      isCurrent,
      pageOwner,
    };
  }
  return <FavoritesContext.Provider value={context}>{children}</FavoritesContext.Provider>;
}

const threadAction = 'ui-control-sm px-2 sm:px-3';

export function FavoriteButton({
  postId,
  guestHref,
  source,
}: {
  postId?: string;
  guestHref?: string | undefined;
  source: string;
}) {
  const context = useContext(FavoritesContext);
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
  if (!context?.reader.csrfToken) return null;
  const saved = postId
    ? !!context.states?.posts.some((post) => post.postId === postId && post.favoriteId)
    : !!context.states?.threadFavoriteId;
  return (
    <ThreadSaveButton
      key={JSON.stringify([context.reader.id, context.pageOwner, context.threadId, postId])}
      placement="thread"
      threadId={context.threadId}
      postId={postId}
      saved={saved}
      source={source}
      current={() => context.reader.current() && context.isCurrent()}
    />
  );
}

type ThreadSaveProps = {
  source: string;
  threadId: string;
  postId?: string | undefined;
  current: () => boolean;
} & ({ placement: 'card'; className: string } | { placement: 'thread'; saved: boolean });

/** Feed rows never read membership at rest. An open thread can show its existing batch read. */
export function ThreadSaveButton(props: ThreadSaveProps) {
  const { threadId, postId, current } = props;
  const [open, setOpen] = useState<boolean>();
  const trigger = useRef<HTMLButtonElement>(null);
  const save = useMemo(() => ({ kind: 'save' as const, threadId, ...(postId ? { postId } : {}) }), [threadId, postId]);
  const card = props.placement === 'card';
  const saved = !card && props.saved;
  const label = saved ? m.favorites_saved() : m.favorites_save();
  return (
    <>
      <Button
        data-slot={card ? 'feed-save' : 'thread-save'}
        ref={trigger}
        type="button"
        variant="ghost"
        size="sm"
        className={card ? props.className : threadAction}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => {
          if (current()) setOpen(true);
        }}
      >
        <Bookmark aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
        {!card && <span className="hidden sm:inline">{label}</span>}
      </Button>
      {open !== undefined && (
        <SaveDialog
          source={props.source}
          open={open}
          onOpenChange={setOpen}
          save={save}
          current={current}
          triggerRef={trigger}
        />
      )}
    </>
  );
}

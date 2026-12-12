import { useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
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
  retry: () => void;
  requestedPosts: readonly string[];
  isCurrent: () => boolean;
  pageOwner: string;
  busy: boolean;
  canSave: boolean;
  canRemove: boolean;
};

const FavoritesContext = createContext<FavoriteContext | null>(null);

export function ThreadFavoriteProvider({
  children,
  threadId,
  postIds,
  pageReady,
  pageOwner,
  isCurrent,
}: {
  children: ReactNode;
  threadId: string;
  postIds: string[];
  pageReady: boolean;
  pageOwner: string;
  isCurrent: () => boolean;
}) {
  const reader = useFavoritesReader();
  const canRead = useFavoriteAdmission('states') === 'available';
  const canSave = useFavoriteAdmission('save') === 'available';
  const canRemove = useFavoriteAdmission('remove') === 'available';
  const ids = [...new Set(postIds)].slice(0, favoriteBatchLimit);
  const query = useQuery({
    queryKey: [...favoritesKey, reader?.id, 'states', pageOwner, threadId, ids],
    enabled: !!reader && canRead && pageReady,
    queryFn: ({ signal }) =>
      readCurrentFavorites(reader!, { subject: reader!.subject, kind: 'states', threadId, postIds: ids }, signal),
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const result = query.data;
  const retryable = query.isError || result?.kind === 'unavailable';
  const states = !retryable && result?.kind === 'states' && result.states.threadId === threadId ? result.states : null;
  let context: FavoriteContext | null = null;
  if (reader?.current() && pageReady && canRead && (states || retryable)) {
    context = {
      reader,
      threadId,
      states,
      requestedPosts: ids,
      busy: query.isFetching,
      canSave,
      canRemove,
      isCurrent,
      pageOwner,
      retry: () => {
        if (reader.current() && isCurrent() && !query.isFetching) void query.refetch();
      },
    };
  }
  return <FavoritesContext.Provider value={context}>{children}</FavoritesContext.Provider>;
}

export function FavoriteButton({ postId }: { postId?: string }) {
  const context = useContext(FavoritesContext);
  if (!context?.reader.csrfToken || (postId && !context.requestedPosts.includes(postId))) return null;
  if (!context.states) {
    if (postId) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span role="status">{m.favorites_state_failed()}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-auto min-h-11 whitespace-normal sm:min-h-9"
          disabled={context.busy}
          onClick={context.retry}
        >
          {context.busy ? m.status_retrying() : m.status_retry()}
        </Button>
      </div>
    );
  }
  const saved = postId
    ? context.states.posts.some((post) => post.postId === postId && post.favoriteId)
    : !!context.states.threadFavoriteId;
  if (!context.canSave && !(saved && context.canRemove)) return null;
  return (
    <ThreadSaveButton
      key={JSON.stringify([context.reader.id, context.pageOwner, context.threadId, postId])}
      placement="thread"
      threadId={context.threadId}
      postId={postId}
      saved={saved}
      busy={context.busy}
      current={() => context.reader.current() && context.isCurrent()}
    />
  );
}

type ThreadSaveProps = {
  threadId: string;
  postId?: string | undefined;
  current: () => boolean;
} & ({ placement: 'card'; className: string } | { placement: 'thread'; saved: boolean; busy: boolean });

/** Feed rows never read membership at rest. An open thread can show its existing batch read. */
export function ThreadSaveButton(props: ThreadSaveProps) {
  const { threadId, postId, current } = props;
  const [open, setOpen] = useState<boolean>();
  const trigger = useRef<HTMLButtonElement>(null);
  const save = useMemo(() => ({ kind: 'save' as const, threadId, ...(postId ? { postId } : {}) }), [threadId, postId]);
  const card = props.placement === 'card';
  const busy = !card && props.busy;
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
        className={card ? props.className : 'min-h-9 px-2 whitespace-normal sm:px-3'}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy && current()) setOpen(true);
        }}
      >
        <Bookmark aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
        {!card && <span className="hidden sm:inline">{label}</span>}
      </Button>
      {open !== undefined && (
        <SaveDialog open={open} onOpenChange={setOpen} save={save} current={current} triggerRef={trigger} />
      )}
    </>
  );
}

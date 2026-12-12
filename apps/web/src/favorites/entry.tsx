import { useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { favoriteBatchLimit, type FavoriteStates } from './contract';
import {
  favoritesKey,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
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

const FavoritesContext = createContext<FavoriteContext | 'checking' | null>(null);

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
  const readAdmission = useFavoriteAdmission('states');
  const canRead = readAdmission === 'available';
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
  let context: FavoriteContext | 'checking' | null = null;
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
  } else if (reader && (readAdmission === 'unknown' || (canRead && query.isPending && query.isFetching))) {
    context = 'checking';
  }
  return <FavoritesContext.Provider value={context}>{children}</FavoritesContext.Provider>;
}

export function FavoriteButton({ postId, showStatus = false }: { postId?: string; showStatus?: boolean }) {
  const context = useContext(FavoritesContext);
  const unavailable = showStatus ? <p role="status">{m.favorites_content_unavailable()}</p> : null;
  if (context === 'checking') return showStatus ? <p role="status">{m.favorites_checking_content()}</p> : null;
  if (!context?.reader.csrfToken || (postId && !context.requestedPosts.includes(postId))) return unavailable;
  const saved = !context.states
    ? undefined
    : postId
      ? (context.states.posts.find((post) => post.postId === postId)?.favoriteId ?? null)
      : context.states.threadFavoriteId;
  if (saved !== undefined && (saved ? !context.canRemove : !context.canSave)) return unavailable;
  return (
    <FavoriteToggle
      key={JSON.stringify([context.reader.id, context.pageOwner, context.threadId, postId])}
      context={context}
      postId={postId}
      saved={saved}
      showStatus={showStatus}
    />
  );
}

function FavoriteToggle({
  context,
  postId,
  saved,
  showStatus,
}: {
  context: FavoriteContext;
  postId: string | undefined;
  saved: string | null | undefined;
  showStatus: boolean;
}) {
  const { threadId } = context;
  // Keep the receipt through a failed refresh, but retire it on an observed change of membership.
  const [membership, setMembership] = useState({ saved });
  useLayoutEffect(() => {
    if (saved !== undefined && membership.saved !== saved) setMembership({ saved });
  }, [membership, saved]);
  const command = useFavoriteCommand(
    context.reader,
    (action) => {
      if (saved === undefined || context.busy || !context.isCurrent()) return false;
      if (action.kind === 'remove') return context.canRemove && action.id === saved;
      return (
        action.kind === 'save' &&
        'threadId' in action &&
        context.canSave &&
        saved === null &&
        action.threadId === threadId &&
        action.postId === postId
      );
    },
    membership,
  );
  if (saved === undefined) {
    if (postId && !showStatus) return null;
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
  const subject = postId ? m.favorites_post() : m.favorites_discussion();
  const label = saved ? m.favorites_remove_target({ subject }) : m.favorites_save_target({ subject });
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-9 px-2 whitespace-normal sm:px-3"
        aria-label={label}
        title={label}
        aria-busy={command.busy || context.busy || undefined}
        aria-disabled={command.busy || context.busy || undefined}
        onClick={() => {
          if (command.busy || context.busy) return;
          void command.run(
            saved
              ? { kind: 'remove', id: saved }
              : { kind: 'save', threadId, ...(postId === undefined ? {} : { postId }) },
          );
        }}
      >
        <Bookmark aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
        <span className="hidden sm:inline">{saved ? m.favorites_saved() : m.favorites_save()}</span>
      </Button>
      {command.failed ? (
        <span role="alert" className="text-xs text-destructive">
          {m.favorites_action_failed()}
        </span>
      ) : null}
    </>
  );
}

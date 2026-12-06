import { useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { createContext, useContext, type ReactNode } from 'react';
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
  states: FavoriteStates;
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
  const context =
    reader?.current() &&
    canRead &&
    pageReady &&
    !query.isError &&
    result?.kind === 'states' &&
    result.states.threadId === threadId
      ? { reader, states: result.states, busy: query.isFetching, canSave, canRemove, isCurrent, pageOwner }
      : reader && (readAdmission === 'unknown' || (canRead && query.isPending && query.isFetching))
        ? 'checking'
        : null;
  return <FavoritesContext.Provider value={context}>{children}</FavoritesContext.Provider>;
}

export function FavoriteButton({ postId, showStatus = false }: { postId?: string; showStatus?: boolean }) {
  const context = useContext(FavoritesContext);
  const unavailable = showStatus ? <p role="status">{m.favorites_content_unavailable()}</p> : null;
  if (context === 'checking') return showStatus ? <p role="status">{m.favorites_checking_content()}</p> : null;
  if (!context || !context.states.threadId || !context.reader.csrfToken) return unavailable;
  const saved = postId
    ? (context.states.posts.find((post) => post.postId === postId)?.favoriteId ?? null)
    : context.states.threadFavoriteId;
  if (saved ? !context.canRemove : !context.canSave) return unavailable;
  return (
    <FavoriteToggle
      key={JSON.stringify([context.reader.id, context.pageOwner, context.states.threadId, postId])}
      context={context}
      threadId={context.states.threadId}
      postId={postId}
      saved={saved}
    />
  );
}

function FavoriteToggle({
  context,
  threadId,
  postId,
  saved,
}: {
  context: FavoriteContext;
  threadId: string;
  postId: string | undefined;
  saved: string | null;
}) {
  const command = useFavoriteCommand(
    context.reader,
    ({ kind }) => context.isCurrent() && (kind === 'remove' ? context.canRemove : context.canSave),
  );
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
          if (context.busy) return;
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

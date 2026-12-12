import { type MenuEntry } from '@rezics/ui/menu';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, BookmarkMinus, RefreshCw } from 'lucide-react';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref } from '../session/return-target';
import type { FavoriteCommand, FavoritePageKey, FavoriteStates } from './contract';
import {
  favoritesKey,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
  useFavoritesReader,
} from './current';

type Save = Extract<FavoriteCommand, { kind: 'save' }>;
type Target = { kind: string; id: string };
type Menu = (entry?: MenuEntry, onOpenChange?: (open: boolean) => void) => ReactNode;
type Preview = { has(key: string): boolean; toggle(key: string): void };
export const SavedPagesContext = createContext<Preview | null>(null);

function saveTarget({ kind, id }: Target, threadId?: string): Save | undefined {
  if (kind === 'thread') return { kind: 'save', threadId: id };
  if (kind === 'post' && threadId) return { kind: 'save', threadId, postId: id };
  if (kind === 'zone' || kind === 'realm' || kind === 'subject' || kind === 'collection')
    return { kind: 'save', resource: { resourceKind: kind, resourceId: id } };
  return;
}

function toggleEntry(saved: boolean, onSelect: () => void, disabled = false): MenuEntry {
  return {
    type: 'item',
    icon: saved ? <BookmarkMinus /> : <Bookmark />,
    label: saved ? m.favorites_unsave() : m.favorites_save(),
    disabled,
    onSelect,
  };
}

export function FavoriteMenu({
  target,
  threadId,
  session,
  href,
  current,
  children,
}: {
  target: Target;
  threadId?: string | undefined;
  session: string | undefined;
  href: string | undefined;
  current: () => boolean;
  children: Menu;
}) {
  const preview = useContext(SavedPagesContext);
  const save = useMemo(() => saveTarget(target, threadId), [target.kind, target.id, threadId]);
  if (!save) return children();
  if (session === 'signed-out' && href)
    return children({ type: 'link', icon: <Bookmark />, label: m.favorites_save(), href: websiteSignInHref(href) });
  if (preview && 'resource' in save) {
    const key = save.resource.resourceKind + ':' + save.resource.resourceId;
    return children(
      toggleEntry(preview.has(key), () => {
        if (current()) preview.toggle(key);
      }),
    );
  }
  if (session !== 'signed-in') return children();
  return (
    <CurrentFavorite save={save} current={current}>
      {children}
    </CurrentFavorite>
  );
}

function membership(states: FavoriteStates | undefined, save: Save) {
  if (!states) return;
  if ('resource' in save) {
    const key: FavoritePageKey = save.resource;
    const row = states.resource;
    return row?.resourceId === key.resourceId && row.resourceKind === key.resourceKind ? row.favoriteId : undefined;
  }
  if (states.threadId !== save.threadId) return;
  return save.postId
    ? (states.posts.find((row) => row.postId === save.postId)?.favoriteId ?? null)
    : states.threadFavoriteId;
}

/** Opening one menu reads its exact target. Never fetch private states for every card in a listing. */
function CurrentFavorite({ save, current, children }: { save: Save; current: () => boolean; children: Menu }) {
  const [open, setOpen] = useState(false);
  const reader = useFavoritesReader();
  const canRead = useFavoriteAdmission('states') === 'available';
  const canSave = useFavoriteAdmission('save') === 'available';
  const canRemove = useFavoriteAdmission('remove') === 'available';
  const enabled = !!reader?.csrfToken && canRead && (canSave || canRemove);
  const query = useQuery({
    queryKey: [...favoritesKey, reader?.id, 'menu', save],
    enabled: enabled && open,
    queryFn: ({ signal }) =>
      readCurrentFavorites(
        reader!,
        'resource' in save
          ? { subject: reader!.subject, kind: 'resource', resource: save.resource }
          : {
              subject: reader!.subject,
              kind: 'states',
              threadId: save.threadId,
              postIds: save.postId ? [save.postId] : [],
            },
        signal,
      ),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const saved = membership(!query.isError && query.data?.kind === 'states' ? query.data.states : undefined, save);
  const visit = useMemo(() => ({ save, saved }), [save, saved]);
  const command = useFavoriteCommand(
    reader,
    (action) =>
      enabled &&
      current() &&
      !query.isFetching &&
      saved !== undefined &&
      (action.kind === 'remove' ? canRemove && action.id === saved : canSave && saved === null && action === save),
    visit,
  );
  let entry: MenuEntry | undefined;
  if (enabled && (query.isError || query.data?.kind === 'unavailable')) {
    entry = {
      type: 'item',
      label: m.status_retry(),
      icon: <RefreshCw />,
      keepOpen: true,
      disabled: query.isFetching,
      onSelect: () => {
        if (current()) void query.refetch();
      },
    };
  } else if (enabled && (query.isPending || (saved !== undefined && (saved ? canRemove : canSave)))) {
    entry = toggleEntry(
      !!saved,
      () => {
        if (saved !== undefined && !command.busy && current())
          void command.run(saved ? { kind: 'remove', id: saved } : save);
      },
      saved === undefined || command.busy || query.isFetching,
    );
  }
  return (
    <>
      {children(entry, setOpen)}
      {command.failed && (
        <span role="alert" className="text-xs text-destructive">
          {m.favorites_action_failed()}
        </span>
      )}
    </>
  );
}

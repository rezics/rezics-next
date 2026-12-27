import type { CollectionTarget } from '@rezics/operations/resource';
import { toast } from '@rezics/ui/toaster';
import { Bookmark, RefreshCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { audienceLabel, type RecordAudience } from '../library/record-audience';
import type { FavoriteStates } from './contract';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from '../paraglide/messages.js';
import {
  favoritesKey,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
  useFavoritesReader,
} from './current';

function destination(audience?: RecordAudience) {
  return audience ? [m.favorites_heading(), audienceLabel(audience)].join(' · ') : m.favorites_heading();
}

export function announceSavedLink(removed: boolean, source?: string, audience?: RecordAudience) {
  const name = source?.trim();
  return toast.add(
    removed
      ? { title: m.favorites_removed() }
      : {
          title: name ? (
            <span className="line-clamp-2">
              {m.favorites_saved()} · <bdi>{name}</bdi>
            </span>
          ) : (
            m.favorites_saved()
          ),
          description: destination(audience),
          type: 'success',
        },
  );
}

export function BookmarkIcon({ saved }: { saved: boolean | undefined }) {
  return saved === undefined ? (
    <RefreshCw aria-hidden />
  ) : (
    <Bookmark aria-hidden fill={saved ? 'currentColor' : 'none'} />
  );
}

// An unavailable batch still owns its controls. Only a confirmed absence allows saving.
export type BookmarkBatch = {
  favorite: FavoriteStates['favorite'] | undefined;
  refreshing: boolean;
  recheck: () => void;
};

export function useBookmark(
  target: CollectionTarget,
  current: () => boolean,
  { source, batch }: { source?: string | undefined; batch?: BookmarkBatch | undefined } = {},
) {
  const reader = useFavoritesReader();
  const read = useFavoriteAdmission('states') === 'available';
  const save = useFavoriteAdmission('save') === 'available';
  const remove = useFavoriteAdmission('remove') === 'available';
  const query = useQuery({
    queryKey: [...favoritesKey, reader?.id, 'single', target],
    enabled: !!reader && read && !batch,
    queryFn: ({ signal }) =>
      readCurrentFavorites(reader!, { subject: reader!.subject, kind: 'states', target }, signal),
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  const result = query.data;
  const favorite = batch
    ? batch.favorite
    : !query.isError && result?.kind === 'states'
      ? result.states.favorite
      : undefined;
  const id = favorite === null ? null : favorite?.id || undefined;
  const visit = useMemo(() => ({}), [target.family, target.id, reader, id]);
  const [checked, setChecked] = useState<object>();
  const [confirmation, setConfirmation] = useState<object | null>(null);
  const mutation = useFavoriteCommand(
    reader,
    (command) =>
      current() &&
      read &&
      (command.kind === 'remove' ? remove && id === command.id : command.kind === 'save' && save && id === null),
    visit,
    () => setConfirmation(visit),
  );
  useEffect(() => {
    if (mutation.failed) toast.add({ title: m.favorites_action_failed() });
  }, [mutation.failed]);
  const refreshing = batch ? batch.refreshing : query.isFetching;
  const disabled = refreshing || mutation.busy;
  // Save can return an existing public link. Only the same ID in the refreshed owner read proves its audience.
  const receipt = useRef<{ notice: string; id: string | undefined } | null>(null);
  const scope = useMemo(() => ({}), [reader, target.family, target.id, read, source]);
  const active = useRef(scope);
  useLayoutEffect(() => {
    active.current = scope;
    return () => {
      active.current = {};
      if (receipt.current) toast.close(receipt.current.notice);
      receipt.current = null;
    };
  }, [scope]);
  useEffect(() => {
    if (!receipt.current || !favorite || favorite.id !== receipt.current.id || !current() || !reader?.current()) return;
    if (favorite.audience !== 'private' && favorite.audience !== 'public') return;
    toast.update(receipt.current.notice, { description: destination(favorite.audience) });
    receipt.current.id = undefined;
  }, [favorite, reader, current]);
  function announceChange(savedId?: string) {
    if (!current() || !reader?.current() || active.current !== scope) return;
    if (receipt.current) toast.close(receipt.current.notice);
    receipt.current = { notice: announceSavedLink(!!id, source), id: savedId };
  }
  const checkLabel = refreshing
    ? m.favorites_checking_saved()
    : checked === visit
      ? m.favorites_check_saved_again()
      : m.favorites_check_saved();
  const label = id === undefined ? checkLabel : id ? m.favorites_saved() : m.favorites_save();
  return {
    label,
    saved: id === undefined ? undefined : !!id,
    available: !!reader?.csrfToken && read && (id ? remove : save),
    disabled,
    confirmation:
      confirmation === visit && id && remove && read && reader?.current() && current() ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirmation(null);
          }}
        >
          <AlertDialogContent className="w-[calc(100%-2rem)]">
            <AlertDialogHeader>
              <AlertDialogTitle>{m.rw_personal_confirm()}</AlertDialogTitle>
              <AlertDialogDescription className="wrap-anywhere">
                {source && <bdi className="mb-2 line-clamp-3 text-foreground">{source}</bdi>}
                <span className="mb-1 block font-medium text-foreground">{destination(favorite?.audience)}</span>
                <span>{m.rw_personal_remove_note()}</span>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{m.action_cancel()}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={disabled}
                onClick={() => {
                  setConfirmation(null);
                  void mutation.run({ kind: 'remove', id, removeNote: true }, announceChange);
                }}
              >
                {m.favorites_remove()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null,
    toggle: () => {
      if (disabled || !read || active.current !== scope || !reader?.current() || !current()) return;
      if (id === undefined) {
        // Keep retry feedback on the action itself, including inside a modal menu.
        setChecked(visit);
        if (batch) batch.recheck();
        else void query.refetch();
        return;
      }
      void mutation.run(id ? { kind: 'remove', id } : { kind: 'save', target }, announceChange);
    },
  };
}

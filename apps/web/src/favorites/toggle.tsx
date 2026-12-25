import type { CollectionTarget } from '@rezics/operations/resource';
import { toast } from '@rezics/ui/toaster';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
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

// Undefined means there is no batch for this control. Null means the batch found no save.
export function useBookmark(
  target: CollectionTarget,
  current: () => boolean,
  {
    source,
    batch,
    refreshing = false,
    announce = false,
  }: { source?: string | undefined; batch?: string | null | undefined; refreshing?: boolean; announce?: boolean } = {},
) {
  const reader = useFavoritesReader();
  const read = useFavoriteAdmission('states') === 'available';
  const save = useFavoriteAdmission('save') === 'available';
  const remove = useFavoriteAdmission('remove') === 'available';
  const query = useQuery({
    queryKey: [...favoritesKey, reader?.id, 'single', target],
    enabled: !!reader && read && !refreshing && batch === undefined,
    queryFn: ({ signal }) =>
      readCurrentFavorites(reader!, { subject: reader!.subject, kind: 'states', target }, signal),
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  const result = query.data;
  const id =
    batch !== undefined
      ? batch
      : !query.isError && result?.kind === 'states'
        ? (result.states.favorite?.id ?? null)
        : undefined;
  const visit = useMemo(() => ({}), [target.family, target.id, reader, id]);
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
  const disabled = refreshing || mutation.busy || (batch === undefined && query.isFetching);
  function announceChange() {
    if (announce) toast.add({ title: id ? m.favorites_removed() : m.favorites_saved() });
  }
  const label = id ? m.favorites_saved() : m.favorites_save();
  return {
    label,
    saved: !!id,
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
                {m.rw_personal_remove_note()}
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
      if (!current()) return;
      if (id === undefined) {
        toast.add({ title: m.favorites_state_failed() });
        void query.refetch();
        return;
      }
      void mutation.run(id ? { kind: 'remove', id } : { kind: 'save', target }, announceChange);
    },
  };
}

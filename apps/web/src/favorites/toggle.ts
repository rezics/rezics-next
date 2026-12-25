import type { CollectionTarget } from '@rezics/operations/resource';
import { toast } from '@rezics/ui/toaster';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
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
    batch,
    refreshing = false,
    announce = false,
  }: { batch?: string | null | undefined; refreshing?: boolean; announce?: boolean } = {},
) {
  const reader = useFavoritesReader();
  const read = useFavoriteAdmission('states') === 'available';
  const save = useFavoriteAdmission('save') === 'available';
  const remove = useFavoriteAdmission('remove') === 'available';
  const visit = useMemo(() => ({}), [target.family, target.id]);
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
  const mutation = useFavoriteCommand(
    reader,
    (command) =>
      current() &&
      read &&
      (command.kind === 'remove' ? remove && id === command.id : command.kind === 'save' && save && id === null),
    visit,
  );
  useEffect(() => {
    if (mutation.failed) toast.add({ title: m.favorites_action_failed() });
  }, [mutation.failed]);
  const label = id ? m.favorites_saved() : m.favorites_save();
  return {
    label,
    saved: !!id,
    available: !!reader?.csrfToken && read && (id ? remove : save),
    disabled: refreshing || mutation.busy || (batch === undefined && query.isFetching),
    toggle: () => {
      if (!current()) return;
      if (id === undefined) {
        toast.add({ title: m.favorites_state_failed() });
        void query.refetch();
        return;
      }
      void mutation.run(id ? { kind: 'remove', id } : { kind: 'save', target }, () => {
        if (announce) toast.add({ title: id ? m.favorites_removed() : m.favorites_saved() });
      });
    },
  };
}

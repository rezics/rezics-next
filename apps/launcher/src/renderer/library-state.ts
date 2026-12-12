import type { GameLibrary, Instance, LibraryChange, LibraryFilter } from '@rezics/launcher-contract';
import { visualNovelPlugin } from '@rezics/launcher-contract';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { useAction, useRemote } from './actions';
import { emptyLibrary, indexLibrary, predicate, type GameSort } from './library-model';

export type LibraryDialogState =
  | { type: 'new'; filter?: LibraryFilter; game?: Instance }
  | { type: 'manage'; game: Instance }
  | { type: 'rename' | 'delete' | 'add' | 'cover' | 'rules'; id: string };

export function useLibraryState(api: DesktopApi, showLibrary: () => void) {
  const { data, accept, pending, error, reload } = useRemote(api.readGameLibrary);
  const [filter, setFilter] = useState<LibraryFilter>({});
  const [sort, setSort] = useState<GameSort>('title');
  const [groupId, setGroupId] = useState<string>();
  const [dialog, setDialog] = useState<LibraryDialogState>();
  const summaries = useRemote(
    useCallback(async () => {
      if (
        !data?.providers.some((p) => p.id === visualNovelPlugin.collection.id) ||
        !data.instances.some((game) => game.kind === 'visual-novel')
      )
        return;
      const journals = await api.listVisualNovelJournals();
      return new Map(journals.map((row) => [row.instanceId, row]));
    }, [api, data]),
    api,
  );
  const journals = summaries.error ? undefined : summaries.data;
  const index = useMemo(() => indexLibrary(data ?? emptyLibrary, journals), [data, journals]);
  const current = index.groups.find((group) => group.id === groupId);
  const matched = useMemo(
    () => index.all.filter(predicate(filter, index.favorites, index.lastPlayed, index.journals)),
    [index, filter],
  );
  const visible = useMemo(
    () => (current ? matched.filter((game) => current.members.has(game.id)) : matched),
    [current, matched],
  );
  const action = useAction();
  useEffect(() => api.onExtensionsChanged(reload), [api, reload]);
  useEffect(() => {
    if (data && !pending && !current && groupId) setGroupId(undefined);
  }, [current, groupId, data, pending]);

  const edit = useCallback(
    async (change: LibraryChange, revision = data?.revision): Promise<GameLibrary> => {
      if (!revision || data?.issue) throw new Error(data?.issue ?? 'Wait for the game library to load.');
      try {
        const saved = await api.editGameLibrary({ ...change, revision });
        accept(saved);
        return saved;
      } catch (error) {
        reload();
        throw error;
      }
    },
    [data, api, accept, reload],
  );

  function browse(id?: string) {
    setGroupId(id);
    setFilter({});
    showLibrary();
  }

  function membership(id: string, instance: Instance, include: boolean) {
    void action.run(() => edit({ action: 'membership', id, instanceIds: [instance.id], include }));
  }

  function change(filter: LibraryFilter) {
    setFilter(filter);
    showLibrary();
  }
  return {
    data,
    pending,
    error,
    reload,
    summaries,
    index,
    matched,
    visible,
    current,
    groupId,
    filter,
    sort,
    setSort,
    change,
    dialog,
    setDialog,
    edit,
    membership,
    browse,
    action,
    locked: action.pending || !!data?.issue || !data,
  };
}
export type LibraryState = ReturnType<typeof useLibraryState>;

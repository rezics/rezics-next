import type { GameLibrary, Instance, LibraryChange, LibraryFilter } from '@rezics/launcher-contract';
import { visualNovelPlugin } from '@rezics/launcher-contract';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DesktopApi } from '../../../shared/desktop';
import { useAction, useRemote } from '../../actions';
import { defaultGameSort, emptyLibrary, indexLibrary, predicate, scopeLibrary, type GameSort } from './library-model';

export type LibraryDialogState =
  | { type: 'new'; filter?: LibraryFilter; game?: Instance }
  | { type: 'manage'; game: Instance }
  | { type: 'rename' | 'delete' | 'add' | 'cover' | 'rules'; id: string };

type GameView = { filter: LibraryFilter; sort: GameSort; groupId: string | undefined };
const initialView: GameView = { filter: {}, sort: defaultGameSort, groupId: undefined };

export function useLibraryState(
  api: DesktopApi,
  showLibrary: (workspaceId: string) => void,
  workspaceId: string,
  includesGame: (game: Instance) => boolean,
  collectionWorkspaceId: string,
  gameWorkspace: boolean,
) {
  const { data, accept, pending, error, reload } = useRemote(api.readGameLibrary);
  const [views, setViews] = useState(() => new Map<string, GameView>());
  const view = views.get(workspaceId) ?? initialView;
  const { groupId } = view;
  const updateView = useCallback(
    (changes: Partial<GameView>, id = workspaceId) =>
      setViews((previous) => new Map(previous).set(id, { ...(previous.get(id) ?? initialView), ...changes })),
    [workspaceId],
  );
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
  const scope = useMemo(() => scopeLibrary(index, includesGame), [index, includesGame]);
  const current =
    collectionWorkspaceId === workspaceId ? scope.groups.find((group) => group.id === groupId) : undefined;
  // After a rule change, the mixed home only exposes its search field.
  const gameControls = gameWorkspace || !!current;
  const filter = useMemo<LibraryFilter>(
    () => (gameControls ? view.filter : { query: view.filter.query }),
    [gameControls, view.filter],
  );
  const sort: GameSort = gameControls ? view.sort : defaultGameSort;
  const matched = useMemo(
    () => scope.all.filter(predicate(filter, index.favorites, index.lastPlayed, index.journals)),
    [index, scope, filter],
  );
  const visible = useMemo(
    () => (current ? matched.filter((game) => current.members.has(game.id)) : matched),
    [current, matched],
  );
  const action = useAction();
  useEffect(() => api.onExtensionsChanged(reload), [api, reload]);
  useEffect(() => {
    if (data && !pending && !current && groupId) updateView({ groupId: undefined });
  }, [current, groupId, data, pending, updateView]);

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

  function browse(id?: string, targetWorkspaceId = id ? collectionWorkspaceId : workspaceId) {
    updateView({ groupId: id, filter: {} }, targetWorkspaceId);
    showLibrary(targetWorkspaceId);
  }

  function membership(id: string, instance: Instance, include: boolean) {
    void action.run(() => edit({ action: 'membership', id, instanceIds: [instance.id], include }));
  }

  function change(filter: LibraryFilter) {
    updateView({ filter });
    showLibrary(workspaceId);
  }
  return {
    data,
    pending,
    error,
    reload,
    summaries,
    index,
    workspaceId,
    scope,
    matched,
    visible,
    current,
    groupId,
    filter,
    sort,
    setSort: (sort: GameSort) => updateView({ sort }),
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

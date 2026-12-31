import type { CreativeTool, GameLibrary, Instance, LibraryChange, LibraryFilter } from '@rezics/launcher-contract';
import { visualNovelPlugin } from '@rezics/launcher-contract';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { matchesDevice, type DeviceFilter } from './shelf';
import type { ResourceShelf } from '../../resources';
import type { DesktopApi } from '../../../shared/desktop';
import { useAction, useRemote } from '../../actions';
import {
  defaultGameSort,
  emptyLibrary,
  gameFilterCount,
  hasFilter,
  indexLibrary,
  predicate,
  scopeLibrary,
  type GameSort,
} from './library-model';

export type LibraryDialogState =
  | { type: 'new'; filter?: LibraryFilter; game?: Instance }
  | { type: 'manage'; game: Instance }
  | { type: 'rename' | 'delete' | 'add' | 'cover' | 'rules'; id: string };

type ShelfView = { device: DeviceFilter; filter: LibraryFilter; sort: GameSort; groupId: string | undefined };
const initialView: ShelfView = { device: 'all', filter: {}, sort: defaultGameSort, groupId: undefined };

export function useLibraryState(
  api: DesktopApi,
  showLibrary: (workspaceId: string) => void,
  workspaceId: string,
  includesGame: (game: Instance) => boolean,
  collectionWorkspaceId: string,
  gameWorkspace: boolean,
) {
  const { data, accept, pending, error, reload } = useRemote(api.readGameLibrary);
  const [views, setViews] = useState(() => new Map<string, ShelfView>());
  const view = views.get(workspaceId) ?? initialView;
  const { groupId } = view;
  const updateView = useCallback(
    (changes: Partial<ShelfView>, id = workspaceId) =>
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
  // Keep the search and sort across the whole workspace. Installation filters belong to game collections and game-capable workspaces.
  const gameControls = gameWorkspace || !!current;
  const filter = useMemo<LibraryFilter>(
    () => (gameControls ? view.filter : { query: view.filter.query }),
    [gameControls, view.filter],
  );
  const sort = view.sort;
  const candidates = current?.games ?? scope.all;
  const visible = useMemo(
    () =>
      hasFilter(filter)
        ? candidates.filter(predicate(filter, index.favorites, index.lastPlayed, index.journals))
        : candidates,
    [index, candidates, filter],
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
    updateView({ groupId: id, filter: {}, device: 'all' }, targetWorkspaceId);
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
    visible,
    current,
    groupId,
    filter,
    sort,
    device: view.device,
    setDevice: (device: DeviceFilter) => {
      updateView({ device });
      showLibrary(workspaceId);
    },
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

// Search shortcuts and the main shelf must agree, including when a saved source hides local copies.
export function useShelfResults(
  { current, filter, visible, device: selection }: LibraryState,
  { rows, showGames, showTools, identifying: lookingUp }: ResourceShelf,
  applications: CreativeTool[] | undefined,
) {
  const identifying = !current && lookingUp;
  // A location lookup has its own scope. Keep the user's filters intact for their return.
  const device = identifying || current ? 'all' : selection;
  const gameFilters = !identifying && gameFilterCount(filter) > 0;
  const installations = !!current || gameFilters;
  return useMemo(() => {
    const games = current || showGames ? visible : [];
    const tools = !installations && showTools ? (applications ?? []) : [];
    const saved = installations ? [] : rows;
    return {
      identifying,
      device,
      gameFilters,
      installations,
      games: device === 'all' ? games : games.filter((game) => matchesDevice({ type: 'game', game }, device)),
      tools: device === 'all' ? tools : tools.filter((tool) => matchesDevice({ type: 'tool', tool }, device)),
      saved: device === 'all' ? saved : saved.filter((row) => matchesDevice({ type: 'resource', row }, device)),
    };
  }, [current, visible, applications, rows, showGames, showTools, identifying, device, gameFilters, installations]);
}
export type ShelfResults = ReturnType<typeof useShelfResults>;

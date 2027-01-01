import { useGameText } from '../../game-text';
import type { CreativeTool, Instance } from '@rezics/launcher-contract';
import type { BindingLocation, LibraryDesktopApi, LibraryRef, LibraryResource } from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { ToolbarButton } from '@rezics/ui/toolbar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { AppWindow, ArrowLeft, Archive, FilePlus2, Gamepad2, LibraryBig, Plus, Upload } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { AddToCollection, CollectionCards, CollectionMenu } from '../collections/collection-page';
import { collectionSummaries, collectionCreators } from '../../../plugins/builtin-plugins';
import type { Tools } from '../../../plugins/creative-tools';
import type { DesktopApi } from '../../../shared/desktop';
import { Failure, Pending } from '../../actions';
import { WorkflowInspector } from '../../creative-workflow';
import type { ResourceShelf } from '../../resources';
import type { WorkspaceState } from '../../workspaces';
import { GameTile } from './installed-games';
import { InstallationIssues } from './installation-issues';
import { WorkspaceShelf } from './workspace-shelf';
import { clearItemFilters } from '../sidebar/shelf-filters';
import { ResourceTile } from './resource-tile';
import { ToolTile } from './tool-tile';
import { CollectionArt } from './library-covers';
import type { LibraryState, ShelfResults } from '../model/library-state';
import { deviceLabels, shelfEntries } from '../model/shelf';
import { WorkbenchLibrary } from '../../workbench-library';
import { useQuickPlay } from './quick-play';

type ShelfProps = {
  api: DesktopApi;
  title: string;
  library: LibraryState;
  resources: LibraryDesktopApi;
  saved: ResourceShelf;
  tools: Tools;
  results: ShelfResults;
  workspaces: WorkspaceState;
  quick: Pick<Parameters<typeof useQuickPlay>[0], 'session' | 'preparations' | 'onLaunched' | 'active'>;
  returnId: string | undefined;
  openPanel: (game: Instance, panel: string, focusId?: string) => void;
  open: (game: Instance) => void;
  openTool: (tool: CreativeTool) => void;
  inspect: (location: BindingLocation, returnId: string) => void;
  gameActions: (game: Instance) => ReactNode;
  toolActions: (tool: CreativeTool) => ReactNode;
  resourceActions: (ref: LibraryRef, resource: LibraryResource) => ReactNode;
  archive: () => void;
  collections: () => void;
  support: () => void;
  create: (id: string) => void;
  addExisting: (() => void) | undefined;
  findGame: () => void;
  hasGames: boolean;
};

export function LibraryPage({
  api,
  title,
  tools,
  library,
  results,
  workspaces,
  resources,
  saved,
  quick: options,
  returnId,
  openPanel,
  open,
  openTool,
  inspect,
  gameActions,
  toolActions,
  resourceActions,
  archive,
  collections,
  support,
  create,
  addExisting,
  findGame,
  hasGames,
}: ShelfProps) {
  const { active } = workspaces;
  const { current, data, pending, filter } = library;
  const { identifying, device, gameFilters, installations } = results;
  const quick = useQuickPlay({ api, library, open, openPanel, ...options });
  const labels = [
    ...(filter.query?.trim() ? ['Results for “' + filter.query.trim() + '”'] : []),
    ...(gameFilters ? ['Filtered games'] : []),
    ...(current ? [] : saved.filters),
    ...(device !== 'all' ? [deviceLabels[device]] : []),
  ];
  const filtered = !identifying && labels.length > 0;
  const gamesWorkspace = active.rule === 'games';
  const entries = useMemo(
    () => shelfEntries(results.games, library.index.lastPlayed, results.tools, results.saved),
    [results, library.index.lastPlayed],
  );
  const t = useGameText();
  const Summary = current && collectionSummaries.get(current.id);
  const outside =
    current && library.index.groups.find((group) => group.id === current.id)?.games.length !== current.games.length;
  const showingGames = !!current || (hasGames && saved.showGames);
  const showingTools = !installations && saved.showTools;
  const waiting = (showingGames && pending && !data) || (showingTools && tools.pending && !tools.data);
  const partial =
    waiting ||
    (!installations && saved.incomplete) ||
    (showingGames && !!library.error) ||
    (showingTools && !!tools.error);
  const existingAction = addExisting && (
    <Button className="ui-control-sm" variant="outline" size="sm" onClick={addExisting}>
      <Plus /> {t('Add existing', '添加现有项目', '新增現有項目')}
    </Button>
  );
  const heading = (
    <h1>
      <bdi>{current?.title ?? title}</bdi> {!partial && <span>{entries.length}</span>}
    </h1>
  );
  const actions = (
    <div className="actions">
      {current ? (
        <>
          {collectionCreators
            .filter((entry) => entry.collection === current.id && entry.action === 'tool')
            .map(({ id, label }) => (
              <Button variant="outline" size="sm" key={id} onClick={() => create(id)}>
                {label}
              </Button>
            ))}
          {current.mode !== 'dynamic' && <AddToCollection library={library} group={current} create={create} />}
          <CollectionMenu group={current} library={library} />
        </>
      ) : (
        <>
          {saved.findBy}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button id="library-add" size="sm" variant="outline" />}>
              <Plus /> {t('Add to library', '添加到库', '加入遊戲庫')}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={saved.create}>
                <FilePlus2 /> {t('New resource', '新建资源', '新增資源')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={findGame}>
                <Gamepad2 /> {t('Find a game', '查找游戏', '尋找遊戲')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={tools.choose} disabled={!tools.data || !!tools.error || tools.picker.pending}>
                <AppWindow /> {t('Add tool', '添加工具', '新增工具')}
              </DropdownMenuItem>
              {addExisting && (
                <DropdownMenuItem onClick={addExisting}>
                  <LibraryBig /> {t('Add existing', '添加现有项目', '新增現有項目')}
                </DropdownMenuItem>
              )}
              {!hasGames && (
                <DropdownMenuItem onClick={() => create('local')}>
                  <Upload /> {t('Import a game', '导入游戏', '匯入遊戲')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {hasGames && (
            <>
              <ToolbarButton
                variant="outline"
                compact
                label={t('Import a game', '导入游戏', '匯入遊戲')}
                icon={<Upload />}
                onClick={() => create('local')}
              />
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={archive}
                aria-label={t('Archived instances', '归档实例', '封存的執行個體')}
                title={t('Archived instances', '归档实例', '封存的執行個體')}
              >
                <Archive />
              </Button>
            </>
          )}
          {active.rule === 'work' && <WorkflowInspector />}
        </>
      )}
    </div>
  );
  const searchOnly = !gameFilters && device === 'all' && (!!current || !saved.filters.length);
  function clearFilters() {
    if (!current) clearItemFilters(library, saved);
    if (gameFilters || searchOnly) library.change(searchOnly ? {} : { query: filter.query });
  }
  const introduction = (
    <>
      {showingGames && !!data?.damaged?.length && (
        <InstallationIssues api={api} issues={data.damaged} refresh={library.reload} />
      )}
      {current && Summary && current.games.length > 0 && (
        <Summary games={current.games} library={library} open={open} openPanel={openPanel} />
      )}
      {current?.extension && <p className="muted">From {current.extension}</p>}
      {outside && current.games.length > 0 && (
        <p className="muted mb-4">Some games in this collection are outside this workspace.</p>
      )}
      {!current && saved.offer}
      {filtered && (
        <div className="active-filter">
          <span>{labels.join(' · ')}</span>
          <Button className="ui-control-sm" size="sm" variant="ghost" onClick={clearFilters}>
            {searchOnly ? 'Clear search' : 'Clear filters'}
          </Button>
        </div>
      )}
      {quick.feedback}
      {!installations && saved.pages}
    </>
  );
  function emptyTitle() {
    if (identifying) return 'No matches for this location';
    if (filtered) return 'No matches in this workspace';
    if (current) {
      if (outside) return 'No games from this collection in this workspace';
      return current.mode === 'dynamic' ? 'No matching games yet' : 'This collection is empty';
    }
    if (active.id === 'all') return 'Your library is empty';
    return gamesWorkspace ? 'No games in this workspace' : 'No items in this workspace';
  }
  const empty = waiting ? (
    <Pending>Loading your library…</Pending>
  ) : partial ? null : (
    <div className={current ? 'empty-collection' : 'empty-library'}>
      {current && (
        <span className="empty-cover">
          <CollectionArt group={current} />
        </span>
      )}
      <div className="shelf-description">
        <h2>{emptyTitle()}</h2>
        {identifying ? (
          <>
            <p>Browse to link an existing item or create one with this location.</p>
            <Button onClick={saved.create}>
              <Plus /> New resource
            </Button>
          </>
        ) : filtered ? (
          <p>Try another name or clear the filters.</p>
        ) : outside ? (
          <>
            <p>The games in this collection are still in your library.</p>
            {existingAction}
          </>
        ) : current?.mode === 'dynamic' ? (
          <Button
            className="ui-control"
            variant="outline"
            onClick={() => library.setDialog({ type: 'rules', id: current.id })}
          >
            Edit filters
          </Button>
        ) : current ? (
          <p>Choose Add to select games or create an installation.</p>
        ) : (
          <>
            <p>
              {gamesWorkspace
                ? 'Import an installed copy or find a game to save.'
                : active.rule === 'work'
                  ? 'Save a project, link a repository or add a desktop application.'
                  : 'Save a project, add a game or link an application on this device.'}
            </p>
            <div className="actions">
              {gamesWorkspace ? (
                <Button onClick={findGame}>
                  <Gamepad2 /> Find a game
                </Button>
              ) : (
                <Button onClick={saved.create}>
                  <Plus /> New resource
                </Button>
              )}
              {existingAction}
              {hasGames && (
                <Button variant="outline" onClick={support}>
                  Game support
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      {!current && !identifying && !filtered && hasGames && library.scope.groups.length > 0 && (
        <>
          <h2 className="shelf-subtitle">Collections</h2>
          <CollectionCards library={library} />
        </>
      )}
    </div>
  );
  return (
    <>
      {current && (
        <Button variant="ghost" size="sm" className="shelf-back" onClick={collections}>
          <ArrowLeft /> Collections
        </Button>
      )}
      <WorkbenchLibrary api={api}>
        {(libraries) => (
          <WorkspaceShelf
            key={JSON.stringify([active.id, library.groupId, filter, device, returnId])}
            libraries={libraries}
            workspace={active}
            onLayoutChange={workspaces.setLayout}
            returnId={returnId}
            entries={entries}
            sort={library.sort}
            setSort={library.setSort}
            heading={heading}
            actions={actions}
            introduction={introduction}
            empty={empty}
          >
            {(item, position) => {
              switch (item.type) {
                case 'game':
                  return (
                    <GameTile
                      instance={item.game}
                      position={position}
                      primary={quick.action(item.game)}
                      actions={gameActions(item.game)}
                      library={library}
                      open={open}
                    />
                  );
                case 'tool':
                  return (
                    <ToolTile
                      api={api}
                      tools={tools}
                      tool={item.tool}
                      position={position}
                      actions={toolActions(item.tool)}
                      open={() => openTool(item.tool)}
                      onOpened={(id) => workspaces.opened(`tool:${id}`)}
                    />
                  );
                case 'resource':
                  return (
                    <ResourceTile
                      row={item.row}
                      position={position}
                      api={resources}
                      inspect={inspect}
                      shelf={saved}
                      actions={resourceActions(item.row.ref, item.row.item)}
                    />
                  );
              }
            }}
          </WorkspaceShelf>
        )}
      </WorkbenchLibrary>
    </>
  );
}

export function LibraryNotice({ library }: { library: LibraryState }) {
  return (
    <>
      <Failure error={library.error ?? library.data?.issue} retry={library.reload} />
      <Failure error={library.action.error} />
      <Failure
        error={library.summaries.error && 'Reading status unavailable. ' + library.summaries.error}
        retry={library.summaries.reload}
      />
    </>
  );
}

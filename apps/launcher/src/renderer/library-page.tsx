import type { Instance, WorkbenchContext } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import {
  ArrowLeft,
  Archive,
  Ellipsis,
  FileArchive,
  FolderOpen,
  Heart,
  ImagePlus,
  Layers3,
  ListFilter,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { collectionSummaries, collectionCreators } from '../plugins/builtin-plugins';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending } from './actions';
import { ApplicationJump } from './application-library';
import { InstalledGames, LibraryLayoutSwitch, type GameShelfView } from './installed-games';
import { CollectionArt } from './library-covers';
import { hasFilter, type LibraryGroup } from './library-model';
import type { LibraryState } from './library-state';
import { WorkbenchLibrary } from './workbench-library';

function CollectionCards({ library }: { library: LibraryState }) {
  const [count, setCount] = useState(36);
  const { groups } = library.scope;
  return (
    <>
      <ul className="collection-grid" aria-label="Your collections">
        <li>
          <button
            className="collection-new"
            disabled={library.locked}
            onClick={() => library.setDialog({ type: 'new' })}
          >
            <Plus aria-hidden="true" />
            Create collection
          </button>
        </li>
        {groups.slice(0, count).map((group) => {
          const Icon = group.mode === 'favorites' ? Heart : group.mode === 'dynamic' ? ListFilter : Layers3;
          return (
            <li key={group.id}>
              <button
                className="collection-cover"
                onClick={() => library.browse(group.id)}
                title={group.title}
                aria-label={group.title + ' collection, ' + group.games.length + ' games'}
              >
                <CollectionArt group={group} />
                <span className="collection-caption">
                  <span className="collection-count">
                    <Icon aria-hidden="true" />
                    {group.games.length} {group.games.length === 1 ? 'game' : 'games'}
                  </span>
                  <strong>{group.title}</strong>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {count < groups.length && (
        <Button variant="outline" className="mt-4" onClick={() => setCount(count + 36)}>
          Show more collections
        </Button>
      )}
    </>
  );
}

export function CollectionPage({ library }: { library: LibraryState }) {
  return (
    <>
      <header className="shelf-heading">
        <h1>
          Collections <span>{library.scope.groups.length}</span>
        </h1>
      </header>
      {library.scope.all.length < library.index.all.length && (
        <p className="muted mb-4">Counts show games in this workspace. Collection edits apply across workspaces.</p>
      )}
      <CollectionCards library={library} />
    </>
  );
}

function CollectionMenu({ library, group }: { library: LibraryState; group: LibraryGroup }) {
  const { id, mode } = group;
  const custom = mode === 'manual' || mode === 'dynamic';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" title="Collection options" aria-label="Collection options" />}
      >
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => library.setDialog({ type: 'cover', id })}>
          <ImagePlus />
          Collection cover
        </DropdownMenuItem>
        {custom && (
          <DropdownMenuItem onClick={() => library.setDialog({ type: 'rename', id })}>
            <Pencil />
            Rename collection
          </DropdownMenuItem>
        )}
        {mode === 'dynamic' && (
          <DropdownMenuItem onClick={() => library.setDialog({ type: 'rules', id })}>
            <ListFilter />
            Edit filters
          </DropdownMenuItem>
        )}
        {custom && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => library.setDialog({ type: 'delete', id })}>
              <Trash2 />
              Delete collection
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AddToCollection({
  library,
  group,
  create,
}: {
  library: LibraryState;
  group: LibraryGroup;
  create: (id: string) => void;
}) {
  const actions = collectionCreators.filter((entry) => entry.collection === group.id && entry.action !== 'tool');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" aria-label={'Add to ' + group.title} title={'Add to ' + group.title} />
        }
      >
        <Plus aria-hidden="true" /> Add
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" sideOffset={10} className="w-64">
        <DropdownMenuItem disabled={library.locked} onClick={() => library.setDialog({ type: 'add', id: group.id })}>
          <FolderOpen />
          Add existing instances
        </DropdownMenuItem>
        {actions.map(({ id, label, action }) => (
          <DropdownMenuItem key={id} onClick={() => create(id)}>
            {action === 'create' ? <Plus /> : <FileArchive />}
            {label}
          </DropdownMenuItem>
        ))}
        {group.mode !== 'provider' && (
          <DropdownMenuItem disabled={library.locked} onClick={() => create('local')}>
            <Upload />
            Import a game
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LocalLibrary({
  api,
  title,
  hasOtherApps,
  tools,
  toolCount = 0,
  library,
  returnId,
  playing,
  openPanel,
  open,
  archive,
  collections,
  support,
  create,
  addExisting,
  ...view
}: GameShelfView & {
  api: DesktopApi;
  title: string;
  hasOtherApps: boolean;
  tools?: ReactNode;
  toolCount?: number;
  library: LibraryState;
  returnId: string | undefined;
  playing: string | undefined;
  openPanel: (game: Instance, panel: string, focusId?: string) => void;
  open: (game: Instance) => void;
  archive: () => void;
  collections: () => void;
  support: () => void;
  create: (id: string) => void;
  addExisting?: (() => void) | undefined;
}) {
  const { current, visible, data, pending, filter } = library;
  const filtered = hasFilter(filter);
  const withTools = !current && !!tools;
  const showTools = withTools && toolCount > 0;
  const Summary = current && collectionSummaries.get(current.id);
  const empty = data && library.scope.all.length === 0;
  const outside =
    current && library.index.groups.find((group) => group.id === current.id)?.games.length !== current.games.length;
  const games = (libraries: WorkbenchContext['libraries']) =>
    visible.length ? (
      <InstalledGames
        key={JSON.stringify([library.workspaceId, library.groupId, library.filter, returnId])}
        returnId={returnId}
        libraries={libraries}
        instances={visible}
        playing={playing}
        query=""
        setQuery={() => library.change({})}
        open={open}
        library={library}
        withTools={withTools}
        {...view}
      />
    ) : null;
  if (view.embedded) return games([]);
  const existingAction = addExisting && (
    <Button variant="outline" size="sm" onClick={addExisting}>
      <Plus /> Add existing
    </Button>
  );
  return (
    <>
      {current && (
        <Button variant="ghost" size="sm" className="shelf-back" onClick={collections}>
          <ArrowLeft />
          Collections
        </Button>
      )}
      <header className="shelf-heading">
        <h1>
          <bdi>{current?.title ?? title}</bdi> <span>{visible.length + (withTools ? toolCount : 0)}</span>
        </h1>
        {withTools && <LibraryLayoutSwitch application layout={view.layout} onLayoutChange={view.onLayoutChange} />}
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
              {existingAction}
              {data && (!empty || showTools) && (
                <Button variant="outline" size="sm" onClick={() => create('local')}>
                  <Upload />
                  Import a game
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="shelf-archive"
                onClick={archive}
                aria-label="Archived instances"
                title="Archived instances"
              >
                <Archive />
                <span>Archived instances</span>
              </Button>
            </>
          )}
        </div>
      </header>
      {current && Summary && current.games.length > 0 && (
        <Summary games={current.games} library={library} open={open} openPanel={openPanel} />
      )}
      {current?.extension && <p className="muted">From {current.extension}</p>}
      {outside && current.games.length > 0 && (
        <p className="muted mb-4">Some games in this collection are outside this workspace.</p>
      )}
      {filtered && (
        <div className="active-filter">
          <span>{filter.query?.trim() ? 'Results for “' + filter.query.trim() + '”' : 'Filtered games'}</span>
          <Button size="sm" variant="ghost" onClick={() => library.change({})}>
            Clear filters
          </Button>
        </div>
      )}
      {withTools && <ApplicationJump toolCount={toolCount} gameCount={visible.length} />}
      {withTools && tools}
      {pending && !data && <Pending>Loading your games…</Pending>}
      {empty && !showTools && !current && !filtered && (
        <div className="empty-library">
          <div className="shelf-description">
            <h2>
              {library.index.all.length
                ? 'No games in this workspace'
                : hasOtherApps
                  ? 'No local games yet'
                  : 'Your local library is empty'}
            </h2>
            <p>
              {library.index.all.length
                ? 'Add an existing game to this workspace or import one from this computer.'
                : 'Bring a game from this computer or open a collection to get started.'}
            </p>
            <div className="actions">
              <Button onClick={() => create('local')}>
                <Upload />
                Import a game
              </Button>
              <Button variant="outline" onClick={support}>
                Game support
              </Button>
            </div>
          </div>
          <h2 className="shelf-subtitle">Collections</h2>
          <CollectionCards library={library} />
        </div>
      )}
      {data && !visible.length && !showTools && (filtered || current) && (
        <div className="empty-collection">
          {current && (
            <span className="empty-cover">
              <CollectionArt group={current} />
            </span>
          )}
          <div className="shelf-description">
            <h2>
              {filtered
                ? withTools
                  ? 'No matches in this workspace'
                  : 'No games match'
                : outside
                  ? 'No games from this collection in this workspace'
                  : current?.mode === 'dynamic'
                    ? 'No matching games yet'
                    : 'This collection is empty'}
            </h2>
            {filtered ? (
              <p>Try another title or clear the filters.</p>
            ) : outside ? (
              <>
                <p>The games in this collection are still in your library.</p>
                {existingAction}
              </>
            ) : current?.mode === 'dynamic' ? (
              <Button variant="outline" onClick={() => library.setDialog({ type: 'rules', id: current.id })}>
                Edit filters
              </Button>
            ) : (
              <p>
                Choose Add to include{' '}
                {collectionCreators.some((c) => c.collection === current?.id && c.action === 'create')
                  ? 'an existing instance or create a new one.'
                  : collectionCreators.some((c) => c.collection === current?.id && c.action === 'import')
                    ? 'a game from your library or import one.'
                    : 'games from your library.'}
              </p>
            )}
          </div>
        </div>
      )}
      <WorkbenchLibrary api={api}>{games}</WorkbenchLibrary>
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

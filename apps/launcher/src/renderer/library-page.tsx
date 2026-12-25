import { type Instance } from '@rezics/launcher-contract';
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
import { useState } from 'react';
import { collectionSummaries, collectionCreators } from '../plugins/builtin-plugins';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending } from './actions';
import { InstalledGames } from './installed-games';
import { CollectionArt } from './library-covers';
import { hasFilter, type LibraryGroup } from './library-model';
import type { LibraryState } from './library-state';
import { WorkbenchLibrary } from './workbench-library';

function CollectionCards({ library }: { library: LibraryState }) {
  const [count, setCount] = useState(36);
  const { groups } = library.index;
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
          Collections <span>{library.index.groups.length}</span>
        </h1>
      </header>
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
  library,
  returnId,
  playing,
  openPanel,
  open,
  archive,
  collections,
  support,
  create,
}: {
  api: DesktopApi;
  library: LibraryState;
  returnId: string | undefined;
  playing: string | undefined;
  openPanel: (game: Instance, panel: string, focusId?: string) => void;
  open: (game: Instance) => void;
  archive: () => void;
  collections: () => void;
  support: () => void;
  create: (id: string) => void;
}) {
  const { current, visible, data, pending, filter } = library;
  const filtered = hasFilter(filter);
  const Summary = current && collectionSummaries.get(current.id);
  const empty = data && library.index.all.length === 0;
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
          {current?.title ?? 'All games'} <span>{visible.length}</span>
        </h1>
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
              {data && !empty && (
                <Button variant="outline" size="sm" onClick={() => create('local')}>
                  <Upload />
                  Import a game
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={archive}>
                <Archive />
                Archived instances
              </Button>
            </>
          )}
        </div>
      </header>
      {current && Summary && current.games.length > 0 && (
        <Summary games={current.games} library={library} open={open} openPanel={openPanel} />
      )}
      {current?.extension && <p className="muted">From {current.extension}</p>}
      {filtered && (
        <div className="active-filter">
          <span>{filter.query?.trim() ? 'Results for “' + filter.query.trim() + '”' : 'Filtered games'}</span>
          <Button size="sm" variant="ghost" onClick={() => library.change({})}>
            Clear filters
          </Button>
        </div>
      )}
      {pending && !data && <Pending>Loading your games…</Pending>}
      {empty && !current && !filtered && (
        <div className="empty-library">
          <div className="shelf-description">
            <h2>Your local library is empty</h2>
            <p>Bring a game from this computer or open a collection to get started.</p>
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
      {data && !visible.length && (filtered || current) && (
        <div className="empty-collection">
          {current && (
            <span className="empty-cover">
              <CollectionArt group={current} />
            </span>
          )}
          <div className="shelf-description">
            <h2>
              {filtered
                ? 'No games match'
                : current?.mode === 'dynamic'
                  ? 'No matching games yet'
                  : 'This collection is empty'}
            </h2>
            {filtered ? (
              <p>Try another title or clear the filters to see all games.</p>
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
      <WorkbenchLibrary api={api}>
        {(libraries) =>
          visible.length ? (
            <InstalledGames
              key={JSON.stringify([library.groupId, library.filter, returnId])}
              returnId={returnId}
              libraries={libraries}
              instances={visible}
              playing={playing}
              query=""
              setQuery={() => library.change({})}
              open={open}
              library={library}
            />
          ) : null
        }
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

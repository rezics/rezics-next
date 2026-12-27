import type { Instance, WorkbenchContext } from '@rezics/launcher-contract';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, Archive, Plus, Upload } from 'lucide-react';
import type { ReactNode } from 'react';
import { AddToCollection, CollectionCards, CollectionMenu } from '../collections/collection-page';
import { collectionSummaries, collectionCreators } from '../../../plugins/builtin-plugins';
import type { DesktopApi } from '../../../shared/desktop';
import { Failure, Pending } from '../../actions';
import { ApplicationJump } from './application-library';
import { InstalledGames, LibraryLayoutSwitch, type GameShelfView } from './installed-games';
import { CollectionArt } from './library-covers';
import { hasFilter } from '../model/library-model';
import type { LibraryState } from '../model/library-state';
import { WorkbenchLibrary } from '../../workbench-library';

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
  const existingAction = addExisting && (
    <Button className="ui-control-sm" variant="outline" size="sm" onClick={addExisting}>
      <Plus /> Add existing
    </Button>
  );
  const heading = (
    <h1>
      <bdi>{current?.title ?? title}</bdi> <span>{visible.length + (withTools ? toolCount : 0)}</span>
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
  );
  const introduction = (
    <>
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
          <Button className="ui-control-sm" size="sm" variant="ghost" onClick={() => library.change({})}>
            Clear filters
          </Button>
        </div>
      )}
    </>
  );
  // A mixed workspace chooses layout once for both sections. Sort stays with its games.
  const standalone = !view.embedded && !withTools && visible.length > 0;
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
        shelf={standalone ? { heading, actions, introduction } : undefined}
        {...view}
      />
    ) : null;
  if (view.embedded) return games([]);
  return (
    <>
      {current && (
        <Button variant="ghost" size="sm" className="shelf-back" onClick={collections}>
          <ArrowLeft />
          Collections
        </Button>
      )}
      {!standalone && (
        <>
          <ListToolbar
            label={current?.title ?? title}
            className="shelf-heading"
            scope={heading}
            view={
              withTools && <LibraryLayoutSwitch application layout={view.layout} onLayoutChange={view.onLayoutChange} />
            }
            actions={actions}
          />
          {introduction}
        </>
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
              <Button className="ui-control" onClick={() => create('local')}>
                <Upload />
                Import a game
              </Button>
              <Button className="ui-control" variant="outline" onClick={support}>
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
              <Button
                className="ui-control"
                variant="outline"
                onClick={() => library.setDialog({ type: 'rules', id: current.id })}
              >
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

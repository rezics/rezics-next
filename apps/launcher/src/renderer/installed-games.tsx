import { installSourceLabel, type Instance, type WorkbenchContext } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ArrowDownWideNarrow, BookOpen, Box, Ellipsis, Heart, LayoutGrid, List, Search } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { GameArt } from './library-covers';
import {
  byKind,
  byName,
  gameTerms,
  readingMetadata,
  libraryWindow,
  type GameSort,
  kinds as kindNames,
} from './library-model';
import type { LibraryState } from './library-state';
import type { Workspace } from './workspace-model';
import { Fragment, memo, useRef, useState, type ReactNode } from 'react';
import { bundledInstancePresentation } from '../plugins/builtin-plugins';

export function GameIcon({ instance }: { instance: Instance }) {
  const Icon = bundledInstancePresentation(instance)?.Icon ?? (instance.kind === 'visual-novel' ? BookOpen : Box);
  return <Icon aria-hidden="true" />;
}

export function instanceMetadata(instance: Instance, includeSource = true) {
  if (instance.openSource) return ['Open-source game', instance.openSource.version];
  const labels = bundledInstancePresentation(instance)
    ?.metadata(instance)
    .filter((value) => value !== false) ?? [instance.kind === 'visual-novel' ? 'Visual novel' : 'Local game'];
  const source = instance.installSource;
  return includeSource && source && source.platform !== 'unknown' ? [...labels, installSourceLabel(source)] : labels;
}

const builtIn = 'installed';

function readLayout(preference: string) {
  try {
    return window.localStorage.getItem(preference) ?? builtIn;
  } catch {
    return builtIn;
  }
}

export type GameShelfView = {
  layout: Workspace['layout'];
  onLayoutChange: (value: Workspace['layout']) => void;
  embedded?: boolean;
  renderActions?: (instance: Instance) => ReactNode;
};

export function LibraryLayoutSwitch({
  application,
  layout,
  onLayoutChange,
}: {
  application?: boolean;
  layout: Workspace['layout'] | undefined;
  onLayoutChange: GameShelfView['onLayoutChange'];
}) {
  const grid = application ? 'Grid' : 'Cover grid';
  const list = application ? 'List' : 'List view';
  return (
    <div role="group" aria-label={application ? 'Application layout' : 'Game view'} className="grid-switch">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-pressed={layout === 'grid'}
        aria-label={grid}
        title={grid}
        onClick={() => onLayoutChange('grid')}
      >
        <LayoutGrid />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-pressed={layout === 'list'}
        aria-label={list}
        title={list}
        onClick={() => onLayoutChange('list')}
      >
        <List />
      </Button>
    </div>
  );
}

export function InstalledGames({
  libraries,
  returnId,
  instances,
  playing,
  query,
  setQuery,
  open,
  library,
  layout: workspaceLayout,
  onLayoutChange,
  embedded,
  renderActions,
  withTools,
}: GameShelfView & {
  withTools?: boolean;
  library?: LibraryState;
  returnId?: string | undefined;
  libraries: WorkbenchContext['libraries'];
  instances: Instance[];
  playing: string | undefined;
  query: string;
  setQuery: (query: string) => void;
  open: (instance: Instance) => void;
}) {
  const search = useRef<HTMLInputElement>(null);
  const [defaultSort, setDefaultSort] = useState<GameSort>('title');
  const sort = library?.sort ?? defaultSort;
  const [anchor, setAnchor] = useState(returnId);
  const [earlier, setEarlier] = useState(0);
  const [later, setLater] = useState(0);
  function startOver() {
    setAnchor(undefined);
    setEarlier(0);
    setLater(0);
  }
  const preference = 'rezics.launcher.gameLayout.' + (library?.workspaceId ?? 'all');
  const [selected, setSelected] = useState(() => readLayout(preference));
  const [temporary, setTemporary] = useState(false);
  const layout = libraries.find((item) => item.id === selected);
  const layouts = [
    { value: builtIn, label: 'Default layout' },
    ...libraries.map(({ id, title, extension }) => ({ value: id, label: `${title} · ${extension}` })),
  ];

  function changeLayout(view: string | null, mode?: Workspace['layout']) {
    if (!view) return;
    startOver();
    if (mode) onLayoutChange(mode);
    setSelected(view);
    try {
      if (view === builtIn) window.localStorage.removeItem(preference);
      else window.localStorage.setItem(preference, view);
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  const needle = query.trim().normalize('NFKC').toLowerCase();
  const games = instances.filter((game) => !needle || gameTerms(game).includes(needle));
  const lastPlayed = library?.index.lastPlayed ?? {};
  const sortOptions = [
    { value: 'title', label: 'Title' },
    { value: 'recent', label: 'Recently played' },
    { value: 'kind', label: 'Game type' },
  ];
  if (layout) {
    const kindsFirst = layout.groupBy === 'kind' || layout.sort === 'kind';
    const direction = layout.descending ? -1 : 1;
    games.sort((a, b) => direction * (kindsFirst ? byKind(a, b) : byName(a, b)));
  } else if (sort === 'recent') games.sort((a, b) => (lastPlayed[b.id] ?? 0) - (lastPlayed[a.id] ?? 0) || byName(a, b));
  else if (sort === 'kind') games.sort(byKind);
  const mode = layout?.layout ?? workspaceLayout;
  const grouped = layout?.groupBy === 'kind' || (!layout && sort === 'kind');
  const { from, to } = libraryWindow(games, anchor, earlier, later);
  return (
    <div className="installed-games">
      {!embedded && (
        <div className="installed-tools">
          {withTools && (
            <h2 id="app-games" tabIndex={-1}>
              Games
            </h2>
          )}
          {!library && (
            <label className="installed-search">
              <Search aria-hidden="true" />
              <span className="sr-only">Search installed games</span>
              <Input
                ref={search}
                name="installedQuery"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search games"
              />
            </label>
          )}
          {!layout && (
            <Select
              items={sortOptions}
              value={sort}
              onValueChange={(value) => {
                if (value === 'title' || value === 'recent' || value === 'kind') {
                  startOver();
                  (library?.setSort ?? setDefaultSort)(value);
                }
              }}
            >
              <SelectTrigger className="sort-trigger" aria-label="Sort games">
                <ArrowDownWideNarrow />
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {sortOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
          <span className="library-tools-line" />
          {libraries.length > 0 && (
            <Select
              name="libraryLayout"
              items={layouts}
              value={layout?.id ?? builtIn}
              onValueChange={(value) => changeLayout(value)}
            >
              <SelectTrigger aria-label="Library layout" title={layout?.extension} className="library-layout-trigger">
                <SelectValue className="min-w-0 truncate">{layout?.title ?? 'Default layout'}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {layouts.map(({ value, label }) => (
                    <SelectItem key={value} value={value} className="max-w-80 whitespace-normal wrap-anywhere">
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
          {!withTools && (
            <LibraryLayoutSwitch
              layout={layout ? undefined : workspaceLayout}
              onLayoutChange={(mode) => changeLayout(builtIn, mode)}
            />
          )}
        </div>
      )}
      {temporary && (
        <p className="muted" role="alert">
          Could not save this layout for next time.
        </p>
      )}
      {games.length ? (
        <>
          {from > 0 && (
            <Button className="mb-5" variant="outline" onClick={() => setEarlier(earlier + 1)}>
              Show previous games ({from})
            </Button>
          )}
          <ul className="library-grid" data-layout={mode} aria-label="Installed games">
            {games.slice(from, to).map((instance, index) => {
              return (
                <Fragment key={instance.id}>
                  {grouped && (index === 0 || games[from + index - 1]?.kind !== instance.kind) && (
                    <li className="library-group">
                      <h2>{kindNames[instance.kind]}</h2>
                    </li>
                  )}
                  <GameTile
                    instance={instance}
                    position={from + index + 1}
                    total={games.length}
                    compact={mode !== 'grid'}
                    deferred={index >= 32}
                    playing={instance.id === playing}
                    open={open}
                    library={library}
                    renderActions={renderActions}
                  />
                </Fragment>
              );
            })}
          </ul>
          {to < games.length && (
            <Button className="my-5" variant="outline" onClick={() => setLater(later + 1)}>
              Show more games ({games.length - to})
            </Button>
          )}
        </>
      ) : (
        <div className="no-game-match">
          <p>No installed games match “{query}”.</p>
          <Button
            variant="outline"
            onClick={() => {
              setQuery('');
              search.current?.focus();
            }}
          >
            Clear search
          </Button>
        </div>
      )}
    </div>
  );
}

const GameTile = memo(function GameTile({
  instance,
  position,
  total,
  compact,
  deferred,
  playing,
  open,
  library,
  renderActions,
}: {
  instance: Instance;
  position: number;
  total: number;
  compact: boolean;
  deferred: boolean;
  playing: boolean;
  open: (instance: Instance) => void;
  library: LibraryState | undefined;
  renderActions: GameShelfView['renderActions'];
}) {
  const favorite = library?.index.favorites.has(instance.id);
  const edition = library?.index.editionLabels.get(instance.id);
  const label = edition ? instance.name + ' · ' + edition : instance.name;
  const collection = library?.current;
  return (
    <li className="game-tile" aria-posinset={position} aria-setsize={total}>
      <button
        className="game-card"
        id={'installed-' + instance.id}
        title={label}
        onClick={() => open(instance)}
        onContextMenu={(event) => {
          if (library) {
            event.preventDefault();
            library.setDialog({ type: 'manage', game: instance });
          }
        }}
      >
        <span className="game-symbol">
          <GameArt game={instance} compact={compact} deferred={deferred} />
        </span>
        <span className="game-description">
          <strong>{instance.name}</strong>
          {edition && <small className="installation-id">{edition}</small>}
          <MetaLine
            className="muted"
            items={readingMetadata(instance, library?.index.journals) ?? instanceMetadata(instance, !edition)}
          />
          {playing && <span className="playing-mark">Playing</span>}
        </span>
      </button>
      {library && (
        <div className="tile-actions">
          <Button
            className="favorite-game"
            size="icon-xs"
            variant="ghost"
            aria-pressed={favorite}
            title={favorite ? 'Unfavorite across workspaces' : 'Favorite across workspaces'}
            aria-label={(favorite ? 'Unfavorite ' : 'Favorite ') + label}
            disabled={library.locked}
            onClick={() => library.membership('favorites', instance, !favorite)}
          >
            <Heart fill={favorite ? 'currentColor' : 'none'} />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button size="icon-xs" variant="ghost" aria-label={'Options for ' + label} title="Game options" />
              }
            >
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {renderActions?.(instance)}
              {renderActions && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                <DropdownMenuLabel>Across workspaces</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => library.setDialog({ type: 'manage', game: instance })}>
                  Collections and cover
                </DropdownMenuItem>
                {collection && collection.mode !== 'dynamic' && (
                  <DropdownMenuItem
                    className="wrap-anywhere"
                    disabled={library.locked}
                    onClick={() => library.membership(collection.id, instance, false)}
                  >
                    Remove from {collection.title}
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </li>
  );
});

import type { Instance, LibraryFilter } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@rezics/ui/shadcn/dropdown-menu';
import { ChevronRight, Ellipsis, FolderPlus, Gamepad2, Heart, Layers, ListFilter, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { GameArt } from './library-covers';
import { LibraryFilters } from './library-filters';
import { hasFilter, railGroups, type Grouping, type LibraryScope, type RailGroup } from './library-model';

function GameRows({
  editionLabels,
  row,
  active,
  playing,
  open,
  openGroup,
  groupId,
  renderActions,
}: {
  editionLabels: ReadonlyMap<string, string>;
  row: RailGroup;
  active?: string | undefined;
  playing?: string | undefined;
  open: (game: Instance) => void;
  openGroup: (id: string) => void;
  groupId?: string | undefined;
  renderActions?: ((game: Instance) => ReactNode) | undefined;
}) {
  const [folded, setCollapsed] = useState<boolean>();
  const collapsed = folded ?? (!!row.startCollapsed && row.id !== groupId);
  const [count, setCount] = useState(60);
  const Icon = row.id === 'favorites' ? Heart : row.collection?.mode === 'dynamic' ? ListFilter : Layers;
  return (
    <section className="rail-section">
      <div className="rail-section-title" data-current={row.collection && groupId === row.id}>
        <button
          className="rail-fold"
          aria-label={(collapsed ? 'Expand ' : 'Collapse ') + row.title}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          <ChevronRight aria-hidden="true" />
        </button>
        {row.collection ? (
          <button
            className="rail-open"
            aria-label={'Open ' + row.title + ' collection'}
            title={row.title}
            onClick={() => openGroup(row.id)}
          >
            <Icon aria-hidden="true" />
            <span>{row.title}</span>
            <small>{row.games.length}</small>
          </button>
        ) : (
          <button className="rail-open" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
            <span>{row.title}</span>
            <small>{row.games.length}</small>
          </button>
        )}
      </div>
      {!collapsed && (
        <ul>
          {row.games.slice(0, count).map((game, index) => {
            const edition = editionLabels.get(game.id);
            const label = edition ? game.name + ' · ' + edition : game.name;
            return (
              <li className="rail-game-row" key={game.id}>
                <button
                  className="rail-game"
                  aria-current={game.id === active ? 'page' : undefined}
                  onClick={() => open(game)}
                  title={label}
                >
                  <span className="rail-thumbnail">
                    <GameArt game={game} compact deferred={index >= 32} />
                  </span>
                  <span className="rail-name">
                    {game.name}
                    {edition && <small className="installation-id">{edition}</small>}
                  </span>
                  {playing === game.id && <span className="rail-playing" aria-label="Playing" />}
                </button>
                {renderActions && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="rail-game-actions"
                          aria-label={'Workspace options for ' + label}
                          title="Workspace options"
                        />
                      }
                    >
                      <Ellipsis />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-60">
                      {renderActions(game)}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            );
          })}
          {row.games.length > count && (
            <li>
              <Button variant="ghost" size="sm" onClick={() => setCount(count + 60)}>
                Show more ({row.games.length - count})
              </Button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function groupingPreference(key: string): Grouping {
  try {
    const value = localStorage.getItem(key);
    if (value === 'kind' || value === 'alphabetical') return value;
  } catch {}
  return 'collection';
}

export function GameSidebar({
  workspaceId,
  title,
  hasTools,
  toolMatches,
  index,
  filter,
  change,
  matched,
  open,
  openGroup,
  active,
  playing,
  groupId,
  save,
  home,
  create,
  add,
  isHome,
  renderActions,
  pinned,
}: {
  workspaceId: string;
  title: string;
  hasTools: boolean;
  toolMatches?: ReactNode;
  index: LibraryScope;
  filter: LibraryFilter;
  change: (filter: LibraryFilter) => void;
  matched: Instance[];
  open: (game: Instance) => void;
  openGroup: (id: string) => void;
  active?: string | undefined;
  playing?: string | undefined;
  groupId?: string | undefined;
  save: () => void;
  home: () => void;
  create: () => void;
  add: () => void;
  isHome: boolean;
  renderActions?: (game: Instance) => ReactNode;
  pinned?: ReactNode;
}) {
  const preference = 'rezics.launcher.grouping.' + workspaceId;
  const [grouping, setGrouping] = useState<Grouping>(() => groupingPreference(preference));
  const filtered = hasFilter(filter);
  const rows = useMemo(() => railGroups(index, grouping, matched, filtered), [index, grouping, matched, filtered]);
  return (
    <>
      <div className="rail-home">
        <Button variant="ghost" aria-current={isHome ? 'page' : undefined} onClick={home} title={title}>
          <Gamepad2 aria-hidden="true" /> <bdi className="truncate">{title}</bdi>
          {!hasTools && <span>{index.all.length}</span>}
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={create} title="New collection" aria-label="New collection">
          <FolderPlus />
        </Button>
      </div>
      <LibraryFilters
        hasTools={hasTools}
        instances={index.all}
        filter={filter}
        change={change}
        matches={matched.length}
        grouping={grouping}
        setGrouping={(value) => {
          setGrouping(value);
          try {
            localStorage.setItem(preference, value);
          } catch {}
        }}
        save={save}
      />
      <nav className="rail-games" aria-label="Game list">
        {filtered ? toolMatches : pinned}
        {rows.map((row) => (
          <GameRows
            key={row.id}
            editionLabels={index.editionLabels}
            row={row}
            active={active}
            playing={playing}
            open={open}
            openGroup={openGroup}
            groupId={groupId}
            renderActions={renderActions}
          />
        ))}
        {!matched.length && !toolMatches && (
          <p className="rail-empty">
            {filtered ? 'No games match.' : index.all.length ? 'No games here yet.' : 'Your games will appear here.'}
          </p>
        )}
      </nav>
      <Button variant="ghost" className="rail-add" onClick={add}>
        <Plus aria-hidden="true" /> Import game
      </Button>
    </>
  );
}

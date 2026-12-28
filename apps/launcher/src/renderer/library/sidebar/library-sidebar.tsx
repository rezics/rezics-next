import type { Instance, LibraryFilter } from '@rezics/launcher-contract';
import { LibraryRailGroup, LibraryRailItem } from '@rezics/ui/library-rail';
import { Button } from '@rezics/ui/shadcn/button';
import { GameMenu } from '../shelf/game-menu';
import { Folder, FolderPlus, Gamepad2, Heart, ListFilter, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { GameArt } from '../shelf/library-covers';
import { LibraryFilters } from './library-filters';
import {
  hasFilter,
  initialRailGroup,
  libraryWindow,
  railGroups,
  type Grouping,
  type LibraryScope,
  type RailGroup,
} from '../model/library-model';

function GameRows({
  editionLabels,
  expanded: inline,
  onExpandedChange: setInline,
  row,
  active,
  playing,
  open,
  openGroup,
  groupId,
  renderActions,
}: {
  editionLabels: ReadonlyMap<string, string>;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  row: RailGroup;
  active?: string | undefined;
  playing?: string | undefined;
  open: (game: Instance) => void;
  openGroup: (id: string) => void;
  groupId?: string | undefined;
  renderActions?: ((game: Instance) => ReactNode) | undefined;
}) {
  // A collection opens over the list. Keep the user's inline group and its scroll position.
  const [browsing, browse] = useState(false);
  const expanded = row.collection ? browsing : inline;
  const onExpandedChange = row.collection ? browse : setInline;
  const [more, setMore] = useState(0);
  const [earlier, setEarlier] = useState(0);
  const { from, to } = libraryWindow(
    row.games,
    expanded ? active : undefined,
    earlier,
    more,
    row.collection ? 8 : undefined,
  );
  const Icon = row.id === 'favorites' ? Heart : row.collection?.mode === 'dynamic' ? ListFilter : Folder;
  return (
    <LibraryRailGroup
      className="rail-section"
      label={<bdi>{row.title}</bdi>}
      icon={row.collection && <Icon />}
      count={row.games.length}
      current={row.id === groupId}
      expanded={expanded}
      disclosureLabel={(expanded ? 'Collapse ' : 'Expand ') + row.title}
      onExpandedChange={onExpandedChange}
      render={
        row.collection
          ? (content) => (
              <button
                type="button"
                aria-label={'Open ' + row.title + ' collection'}
                aria-current={row.id === groupId ? 'page' : undefined}
                title={row.title}
                onClick={() => {
                  browse(false);
                  openGroup(row.id);
                }}
              >
                {content}
              </button>
            )
          : undefined
      }
    >
      {expanded &&
        (row.games.length ? (
          <ul>
            {from > 0 && (
              <li>
                <Button variant="ghost" size="sm" onClick={() => setEarlier(earlier + 1)}>
                  Show previous ({from})
                </Button>
              </li>
            )}
            {row.games.slice(from, to).map((game, index) => {
              const edition = editionLabels.get(game.id);
              const label = edition ? game.name + ' · ' + edition : game.name;
              return (
                <li key={game.id}>
                  <LibraryRailItem
                    label={<bdi>{game.name}</bdi>}
                    detail={edition}
                    current={game.id === active}
                    thumbnail={<GameArt game={game} compact deferred={index >= 32} />}
                    trailing={playing === game.id && <span className="rail-playing" aria-label="Playing" />}
                    render={(content) => (
                      <GameMenu game={game} label={label} actions={renderActions?.(game)}>
                        <button
                          type="button"
                          className="rail-game"
                          aria-current={game.id === active ? 'page' : undefined}
                          onClick={() => {
                            browse(false);
                            open(game);
                          }}
                          title={label}
                        >
                          {content}
                        </button>
                      </GameMenu>
                    )}
                  />
                </li>
              );
            })}
            {row.games.length > to && (
              <li>
                <Button variant="ghost" size="sm" onClick={() => setMore(more + 1)}>
                  Show more ({row.games.length - to})
                </Button>
              </li>
            )}
          </ul>
        ) : (
          <p className="rail-empty">No games here yet.</p>
        ))}
    </LibraryRailGroup>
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
  const [choice, choose] = useState<{ grouping: Grouping; id: string | null; active: string | undefined }>();
  const chosen = choice?.grouping === grouping ? choice : undefined;
  const source = chosen?.id ? rows.find((row) => row.id === chosen.id) : undefined;
  const expanded =
    chosen?.id === null && chosen.active === active
      ? null
      : source && (!active || chosen?.active === active || source.games.some((game) => game.id === active))
        ? source.id
        : initialRailGroup(rows, groupId, active);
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
      {/* Start each result set at its first window without remounting the search field. */}
      <nav key={JSON.stringify([grouping, filter])} className="rail-games" aria-label="Game list">
        {filtered ? toolMatches : pinned}
        {rows.map((row) => (
          <GameRows
            key={row.id}
            expanded={row.id === expanded}
            onExpandedChange={(open) => choose({ grouping, active, id: open ? row.id : null })}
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

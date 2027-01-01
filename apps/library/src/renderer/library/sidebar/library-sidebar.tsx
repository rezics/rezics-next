import { useGameText } from '../../game-text';
import type { Instance, LibraryFilter } from '@rezics/launcher-contract';
import { LibraryRailGroup, LibraryRailItem } from '@rezics/ui/library-rail';
import { Button } from '@rezics/ui/shadcn/button';
import { GameMenu } from '../shelf/game-menu';
import { Folder, FolderPlus, Gamepad2, Heart, LayoutGrid, ListFilter, Plus } from 'lucide-react';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { GameArt } from '../shelf/library-covers';
import { LibrarySearch } from './library-filters';
import type { ItemFilters } from './shelf-filters';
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
  expanded,
  onExpandedChange,
  row,
  active,
  playing,
  open,
  openGroup,
  current,
  renderActions,
}: {
  editionLabels: ReadonlyMap<string, string>;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  row: RailGroup;
  active?: string | undefined;
  playing?: string | undefined;
  open: (game: Instance, collectionId?: string) => void;
  openGroup: (id: string) => void;
  current: boolean;
  renderActions?: ((game: Instance) => ReactNode) | undefined;
}) {
  const [page, setPage] = useState({ anchor: active, earlier: 0, later: 0 });
  const { from, to } = libraryWindow(
    row.games,
    expanded ? page.anchor : undefined,
    page.earlier,
    page.later,
    row.collection ? 8 : undefined,
  );
  const visible = expanded ? row.games.slice(from, to) : [];
  // Opening a visible game must not slide the window or reset another collection's position.
  if (expanded && active && active !== page.anchor && !visible.some((game) => game.id === active)) {
    setPage({ anchor: active, earlier: 0, later: 0 });
  }
  // Reveal the first member on a deliberate expansion at the bottom of a short rail.
  const opening = useRef(false);
  const revealFirst = useCallback((list: HTMLElement | null) => {
    if (!list || !opening.current) return;
    opening.current = false;
    const group = list.closest('[data-slot="library-rail-group"]');
    const rail = group?.closest('nav');
    if (!group || !rail) return;
    const { top, bottom } = rail.getBoundingClientRect();
    const first = list.firstElementChild ?? list;
    const missing = first.getBoundingClientRect().bottom - bottom;
    const room = group.getBoundingClientRect().top - top;
    if (missing > 0 && room > 0) rail.scrollTop += Math.min(Math.ceil(missing), Math.floor(room));
  }, []);
  const t = useGameText();
  const title = row.id === 'favorites' ? t('Favorites', '收藏', '我的最愛') : row.title;
  const Icon = row.id === 'favorites' ? Heart : row.collection?.mode === 'dynamic' ? ListFilter : Folder;
  return (
    <LibraryRailGroup
      className="rail-section"
      label={<bdi>{title}</bdi>}
      icon={row.collection && <Icon />}
      count={row.games.length}
      current={current}
      expanded={expanded}
      disclosureLabel={(expanded ? t('Collapse ', '收起 ', '收合 ') : t('Expand ', '展开 ', '展開 ')) + title}
      onExpandedChange={(show) => {
        opening.current = show;
        onExpandedChange(show);
      }}
      render={
        row.collection
          ? (content) => (
              <button
                type="button"
                aria-label={t('Open ' + title + ' collection', '打开收藏集 ' + title, '開啟收藏集 ' + title)}
                aria-current={current ? 'page' : undefined}
                title={title}
                onClick={() => openGroup(row.id)}
              >
                {content}
              </button>
            )
          : undefined
      }
    >
      {expanded &&
        (row.games.length ? (
          <ul ref={revealFirst}>
            {from > 0 && (
              <li>
                <Button variant="ghost" size="sm" onClick={() => setPage({ ...page, earlier: page.earlier + 1 })}>
                  {t('Show previous', '显示前面的项目', '顯示前面的項目')} ({from})
                </Button>
              </li>
            )}
            {visible.map((game, index) => {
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
                          onClick={() => open(game, row.collection?.id)}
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
                <Button variant="ghost" size="sm" onClick={() => setPage({ ...page, later: page.later + 1 })}>
                  {t('Show more', '显示更多', '顯示更多')} ({row.games.length - to})
                </Button>
              </li>
            )}
          </ul>
        ) : (
          <p ref={revealFirst} className="rail-empty">
            No games here yet.
          </p>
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
  mixed,
  filters,
  results,
  index,
  filter,
  change,
  matched,
  activeGroup,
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
  mixed: boolean;
  filters: ItemFilters | undefined;
  results: ReactNode;
  index: LibraryScope;
  filter: LibraryFilter;
  change: (filter: LibraryFilter) => void;
  matched: Instance[];
  activeGroup?: string | undefined;
  open: (game: Instance, collectionId?: string) => void;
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
  const preference = 'rezics.library.grouping.' + workspaceId;
  const [grouping, setGrouping] = useState<Grouping>(() => groupingPreference(preference));
  const filtered = hasFilter(filter);
  const games = filtered ? matched : index.all;
  const rows = useMemo(() => railGroups(index, grouping, games, filtered), [index, grouping, games, filtered]);
  // A search can hide whole groups. Its disclosure choices never replace the workspace's.
  const [opened, setOpened] = useState<Partial<Record<Grouping, ReadonlySet<string>>>>({});
  const [search, setSearch] = useState<{ filter: LibraryFilter; grouping: Grouping; ids: ReadonlySet<string> }>();
  const choices = filtered
    ? search?.filter === filter && search.grouping === grouping
      ? search.ids
      : undefined
    : opened[grouping];
  const source = useMemo(
    () => initialRailGroup(rows, activeGroup ?? groupId, active),
    [rows, activeGroup, groupId, active],
  );
  const t = useGameText();
  const expanded = choices ?? new Set(source ? [source] : []);
  function remember(ids: ReadonlySet<string>) {
    if (filtered) setSearch({ filter, grouping, ids });
    else setOpened((previous) => ({ ...previous, [grouping]: ids }));
  }
  // Seed each view once, when its rows arrive. Shelf navigation never toggles a group.
  if (!choices && source) remember(expanded);
  function toggle(id: string, show: boolean) {
    const ids = new Set(expanded);
    if (show) ids.add(id);
    else ids.delete(id);
    remember(ids);
  }
  return (
    <>
      <div className="rail-home">
        <Button
          variant="ghost"
          aria-current={isHome ? 'page' : undefined}
          onClick={home}
          aria-label={t('Show ', '显示 ', '顯示 ') + title}
          title={title}
        >
          {mixed ? <LayoutGrid aria-hidden="true" /> : <Gamepad2 aria-hidden="true" />}{' '}
          <bdi className="truncate">{title}</bdi>
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={create}
          title={t('New collection', '新建收藏集', '新增收藏集')}
          aria-label={t('New collection', '新建收藏集', '新增收藏集')}
        >
          <FolderPlus />
        </Button>
      </div>
      <LibrarySearch
        filter={filter}
        change={change}
        items={filters}
        games={{
          mixed,
          instances: index.all,
          matches: matched.length,
          grouping,
          setGrouping(value) {
            setGrouping(value);
            try {
              localStorage.setItem(preference, value);
            } catch {}
          },
          save,
        }}
      />
      {/* Start each result set at its first window without remounting the search field. */}
      <nav key={JSON.stringify([grouping, filter])} className="rail-games" aria-label="Library shortcuts">
        {filtered ? results : pinned}
        {rows.map((row) => (
          <GameRows
            key={row.id}
            expanded={expanded.has(row.id)}
            onExpandedChange={(show) => toggle(row.id, show)}
            editionLabels={index.editionLabels}
            row={row}
            active={row.id === source ? active : undefined}
            playing={playing}
            open={open}
            openGroup={openGroup}
            current={!active && row.id === groupId}
            renderActions={renderActions}
          />
        ))}
        {!games.length && !results && (
          <p className="rail-empty">
            {filtered
              ? t('No matches.', '没有匹配项。', '沒有相符的項目。')
              : t('Your installed games will appear here.', '已安装的游戏会显示在这里。', '已安裝的遊戲會顯示在這裡。')}
          </p>
        )}
      </nav>
      <Button variant="ghost" className="rail-add" onClick={add}>
        <Plus aria-hidden="true" /> {t('Import game', '导入游戏', '匯入遊戲')}
      </Button>
    </>
  );
}

import { useGameText } from '../../game-text';
import type { WorkbenchContext } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ViewPair } from '@rezics/ui/view-menu';
import { ListToolbar } from '@rezics/ui/toolbar';
import { SortMenu } from '@rezics/ui/sort-selector';
import { LayoutGrid, List } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import type { Workspace } from '../../workspace-model';
import type { CardPosition } from './shelf-card';
import { shelfWindow, type ShelfEntry } from '../model/shelf';
import { byKind, byName, shelfOrder, kindName, type GameSort } from '../model/library-model';

const builtIn = 'default';
function readLayout(preference: string) {
  try {
    return window.localStorage.getItem(preference) ?? builtIn;
  } catch {
    return builtIn;
  }
}

type Props = {
  workspace: Workspace;
  onLayoutChange: (value: Workspace['layout']) => void;
  returnId?: string | undefined;
  libraries: WorkbenchContext['libraries'];
  entries: ShelfEntry[];
  sort: GameSort;
  setSort: (value: GameSort) => void;
  heading: ReactNode;
  actions: ReactNode;
  introduction: ReactNode;
  empty: ReactNode;
  children: (entry: ShelfEntry, position: CardPosition) => ReactNode;
};

export function WorkspaceShelf({
  libraries,
  returnId,
  entries,
  workspace,
  onLayoutChange,
  sort,
  setSort,
  heading,
  actions,
  introduction,
  empty,
  children,
}: Props) {
  const [anchor, setAnchor] = useState(returnId);
  const [earlier, setEarlier] = useState(0);
  const [later, setLater] = useState(0);
  function startOver() {
    setAnchor(undefined);
    setEarlier(0);
    setLater(0);
  }
  const preference = 'rezics.library.layout.' + workspace.id;
  const [selected, setSelected] = useState(() => readLayout(preference));
  const [temporary, setTemporary] = useState(false);
  const layout = libraries.find((item) => item.id === selected);
  const layouts = [
    { value: builtIn, label: 'Default layout' },
    ...libraries.map(({ id, title, extension }) => ({ value: id, label: `${title} · ${extension}` })),
  ];

  function changeLayout(view: string | null, mode?: Workspace['layout']) {
    if (!view) return;
    // The built-in Grid and List show the same window. Extensions can supply a different order.
    if (layout || view !== builtIn) startOver();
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

  const t = useGameText();
  const gamesOnly = entries.every((item) => item.type === 'game');
  const noun = gamesOnly ? t('games', '游戏', '遊戲') : t('items', '项目', '項目');
  const kindLabel = gamesOnly ? t('Game type', '游戏类型', '遊戲類型') : t('Type', '类型', '類型');
  const mixed = entries.some((item) => item.kind !== entries[0]?.kind);
  const sortOptions: { value: GameSort['field']; label: string }[] = [
    { value: 'title', label: t('Title', '标题', '標題') },
  ];
  if (sort.field === 'recent' || entries.some((item) => item.time))
    sortOptions.push({
      value: 'recent',
      label: gamesOnly ? t('Last played', '上次游玩', '上次遊玩') : t('Last used', '上次使用', '上次使用'),
    });
  if (mixed || sort.field === 'kind') sortOptions.push({ value: 'kind', label: kindLabel });

  function changeOrder(change: Partial<GameSort>) {
    startOver();
    setSort({ ...sort, ...change });
  }
  const items = useMemo(() => {
    if (layout) {
      const kindsFirst = layout.groupBy === 'kind' || layout.sort === 'kind';
      const direction = layout.descending ? -1 : 1;
      return entries.toSorted((a, b) => direction * (kindsFirst ? byKind(a, b) : byName(a, b)));
    }
    return entries.toSorted(shelfOrder(sort));
  }, [entries, layout, sort]);
  const mode = layout?.layout ?? workspace.layout;
  const grouped = layout ? layout.groupBy === 'kind' : sort.group === 'kind' && mixed;
  const { rows, previous, remaining } = useMemo(
    () => shelfWindow(items, anchor, earlier, later),
    [items, anchor, earlier, later],
  );
  return (
    <div className="workspace-shelf">
      <ListToolbar
        className="installed-tools shelf-heading"
        label="Library controls"
        scope={heading}
        actions={actions}
        sort={
          !layout &&
          items.length > 1 && (
            <SortMenu<GameSort['field'], GameSort['group']>
              label={t('Sort ', '排序 ', '排序 ') + noun}
              options={sortOptions}
              value={sort.field}
              onValueChange={(field) => changeOrder({ field, direction: field === 'recent' ? 'desc' : 'asc' })}
              direction={{
                label: t('Direction', '方向', '方向'),
                value: sort.direction,
                ascending: sort.field === 'recent' ? t('Oldest first', '最早优先', '最早優先') : 'A to Z',
                descending: sort.field === 'recent' ? t('Newest first', '最新优先', '最新優先') : 'Z to A',
                onValueChange: (direction) => changeOrder({ direction }),
              }}
              group={
                mixed || sort.group !== 'none'
                  ? {
                      label: t('Group by', '分组', '分組'),
                      value: sort.group,
                      options: [
                        { value: 'none', label: t('No grouping', '不分组', '不分組') },
                        { value: 'kind', label: kindLabel },
                      ],
                      onValueChange: (group) => changeOrder({ group }),
                    }
                  : undefined
              }
            />
          )
        }
        view={
          <>
            {libraries.length > 0 && (
              <Select
                name="libraryLayout"
                items={layouts}
                value={layout?.id ?? builtIn}
                onValueChange={(value) => changeLayout(value)}
              >
                <SelectTrigger
                  aria-label={t('Library layout', '游戏库布局', '遊戲庫版面配置')}
                  title={layout?.extension}
                  className="library-layout-trigger"
                >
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
            <ViewPair
              label={t('Library view', '游戏库视图', '遊戲庫檢視')}
              value={layout ? undefined : workspace.layout}
              options={[
                { value: 'grid', label: t('Cover grid', '封面网格', '封面格狀'), icon: <LayoutGrid /> },
                { value: 'list', label: t('List view', '列表视图', '清單檢視'), icon: <List /> },
              ]}
              onValueChange={(mode: Workspace['layout']) => changeLayout(builtIn, mode)}
            />
          </>
        }
      />
      {introduction}
      {temporary && (
        <p className="muted" role="alert">
          {t('Could not save this layout for next time.', '无法保存此布局。', '無法儲存此版面配置。')}
        </p>
      )}
      {items.length ? (
        <>
          {previous > 0 && (
            <Button className="ui-control mb-5" variant="outline" onClick={() => setEarlier(earlier + 1)}>
              Show previous {noun} ({previous})
            </Button>
          )}
          <ul
            className="library-grid"
            data-layout={mode}
            aria-label={
              gamesOnly ? t('Installed games', '已安装游戏', '已安裝遊戲') : t('Library items', '库项目', '遊戲庫項目')
            }
          >
            {rows.map(({ item, position }, index) => (
              <Fragment key={item.id}>
                {grouped && (index === 0 || rows[index - 1]?.item.kind !== item.kind) && (
                  <li className="library-group">
                    <h2>{kindName(item.kind)}</h2>
                  </li>
                )}
                {children(item, { position, total: items.length, compact: mode !== 'grid', deferred: index >= 32 })}
              </Fragment>
            ))}
          </ul>
          {remaining > 0 && (
            <Button className="ui-control my-5" variant="outline" onClick={() => setLater(later + 1)}>
              Show more {noun} ({remaining})
            </Button>
          )}
        </>
      ) : (
        empty
      )}
    </div>
  );
}

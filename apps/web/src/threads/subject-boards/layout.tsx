import { boardItemLimit, type BoardItem, type BoardLayoutKind, type SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { cn } from '@rezics/ui/utils';
import { GripVertical, CheckIcon, CornerDownLeftIcon, PlusIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { BoardLabel, destinationName, Dimensions } from './layout-labels';
import { groupedItems, placeItems, stepItems, tierPalette, type Destination } from './layout-model';
import { PlacementTools, TextCandidate } from './layout-tools';
import { RankFinder } from './rank-finder';
import { boardNames } from './model';

export { resetBoard } from './layout-model';

export function createBoard(kind: BoardLayoutKind): SubjectBoard {
  const blank: SubjectBoard = {
    kind,
    title: '',
    rows: [],
    columns: [],
    slots: [],
    colors: [],
    items: [],
    style: {},
    gap: 8,
  };
  switch (kind) {
    case 'tier':
      return { ...blank, rows: ['SS', 'S', 'A', 'B', 'C'], colors: tierPalette.slice(0, 5) };
    case 'matrix':
      return {
        ...blank,
        rows: [m.board_layout_good(), m.board_layout_neutral(), m.board_layout_evil()],
        columns: [m.board_layout_lawful(), m.board_layout_neutral(), m.board_layout_chaotic()],
      };
    case 'grid':
      return {
        ...blank,
        rows: ['', '', ''],
        columns: ['', '', ''],
        slots: [
          m.board_layout_first(),
          m.board_layout_favorite(),
          m.board_layout_moving(),
          m.board_layout_again(),
          m.board_layout_gem(),
          m.board_layout_overrated(),
          m.board_layout_childhood(),
          m.board_layout_year(),
          m.board_layout_recommend(),
        ],
      };
    case 'ranking':
      return blank;
  }
}

type LayoutProps = {
  board: SubjectBoard;
  renderItem: (item: BoardItem) => ReactNode;
  itemName?: (item: BoardItem) => string;
  onChange?: (board: SubjectBoard) => void;
  placementOnly?: boolean;
  standalone?: boolean;
  actions?: ReactNode;
  selected?: readonly string[];
  onSelect?: (keys: string[]) => void;
  onAdd?: (cell: number) => void;
  onImage?: ((item: BoardItem, file: File) => void) | undefined;
};

/** A cell drop appends. An item drop inserts before or after the indicated occurrence. */
function dropTarget(event: DragEvent, cell: number, vertical: boolean): Destination {
  const tile = (event.target as Element).closest<HTMLElement>('[data-board-key]');
  const anchor = tile?.dataset.boardKey;
  if (!tile || !anchor) return { cell };
  const rect = tile.getBoundingClientRect();
  const after = vertical ? event.clientY > rect.top + rect.height / 2 : event.clientX > rect.left + rect.width / 2;
  return { cell, anchor, after };
}

export function BoardLayout({
  board,
  onChange,
  selected,
  placementOnly,
  standalone = false,
  actions,
  onSelect,
  onAdd,
  onImage,
  renderItem,
  itemName,
}: LayoutProps) {
  const [local, setLocal] = useState<string[]>([]);
  const selection = new Set(onChange ? (selected ?? local) : []);
  const select = onSelect ?? setLocal;
  const dragging = useRef<ReadonlySet<string> | null>(null);
  const single = useRef<HTMLButtonElement>(null);
  const placed = useRef(false);
  const stepped = useRef<HTMLButtonElement | null>(null);
  // Moving a focused DOM node keeps focus but can slide it underneath the sticky tools.
  useLayoutEffect(() => {
    if (placed.current) {
      placed.current = false;
      single.current?.focus({ preventScroll: true });
      single.current?.scrollIntoView({ block: 'center' });
    }
    const item = stepped.current;
    stepped.current = null;
    if (item?.isConnected) item.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [board.items]);
  const [hover, setHover] = useState<Destination | null>(null);
  const { cells, pool } = groupedItems(board);
  const candidate =
    standalone && board.kind === 'ranking' && selection.size === 1
      ? board.items.find((entry) => selection.has(entry.key))
      : undefined;
  const order = cells
    .flat()
    .concat(pool)
    .map((item) => item.key);
  const matrix = board.kind === 'matrix';
  const grid = board.kind === 'grid';
  const span = board.columns.length;
  const name = board.title.trim() || boardNames()[board.kind];
  const full = board.items.length >= boardItemLimit;

  function move(target: Destination, keys: ReadonlySet<string> = selection) {
    const next = placeItems(board, keys, target);
    if (next === board) return;
    onChange?.(next);
    select([]);
  }
  function toggle(key: string, range: boolean) {
    const next = new Set(selection);
    const anchor = Array.from(selection).at(-1);
    if (range && anchor && order.includes(anchor)) {
      const start = order.indexOf(anchor);
      const end = order.indexOf(key);
      for (const id of order.slice(Math.min(start, end), Math.max(start, end) + 1)) next.add(id);
    } else if (selection.has(key)) next.delete(key);
    else next.add(key);
    select([...next]);
  }
  function finishDrag() {
    dragging.current = null;
    setHover(null);
  }

  function entry(item: BoardItem, index: number, ranking: boolean) {
    const active = selection.has(item.key);
    const choice = (placementOnly || standalone) && (item.cell === -1 || ranking);
    const title = itemName?.(item) || item.label || m.board_layout_item({ number: index + 1 });
    const marker =
      hover?.anchor === item.key
        ? ranking
          ? hover.after
            ? 'border-b-2'
            : 'border-t-2'
          : hover.after
            ? 'border-e-2'
            : 'border-s-2'
        : '';
    return (
      <div
        key={item.key}
        data-board-key={onChange ? item.key : undefined}
        className={cn(
          'relative flex min-w-0 max-w-full items-center gap-2',
          onChange && 'min-h-8 min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
          ranking && 'w-full py-1',
          standalone && ranking && 'bg-background shadow-xs',
          choice && 'min-h-11 min-w-11 rounded-md border border-border py-1 ps-2 pe-7',
          marker && 'border-primary',
          marker,
        )}
      >
        {standalone && ranking ? <GripVertical aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
        {ranking ? <span className="min-w-8 text-center text-lg font-bold tabular-nums">{index + 1}</span> : null}
        <div
          className={`min-w-0 max-w-full ${ranking ? '' : 'mx-auto'} ${onChange ? 'pointer-events-none select-none' : ''}`}
        >
          {renderItem(item)}
        </div>
        {onChange ? (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={m.board_layout_select({
              name: title,
              number: index + 1,
              cell: destinationName(board, item.cell),
            })}
            ref={standalone && active && selection.size === 1 ? single : undefined}
            aria-pressed={active}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            title={title}
            className={`absolute inset-0 size-full cursor-grab rounded-md p-0 ${standalone ? 'scroll-mt-32 scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)]' : ''} hover:bg-primary/10 active:cursor-grabbing ${active ? 'bg-primary/10 ring-2 ring-primary ring-inset' : ''}`}
            draggable
            onDragStart={(event) => {
              event.stopPropagation();
              dragging.current = active ? selection : new Set([item.key]);
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('application/x-rezics-board', 'move');
              event.dataTransfer.setDragImage(event.currentTarget.parentElement!, 12, 12);
            }}
            onDragEnd={finishDrag}
            onDragOver={(event) => {
              if (!onImage || !event.dataTransfer.types.includes('Files')) return;
              event.stopPropagation();
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
            }}
            onDrop={(event) => {
              const file = event.dataTransfer.files[0];
              if (!file || !onImage) return;
              event.stopPropagation();
              event.preventDefault();
              onImage(item, file);
            }}
            onPaste={(event) => {
              const file = event.clipboardData.files[0];
              if (!file || !onImage) return;
              event.stopPropagation();
              event.preventDefault();
              onImage(item, file);
            }}
            onClick={(event) => toggle(item.key, event.shiftKey)}
            onKeyDown={(event) => {
              if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
              event.preventDefault();
              const next = stepItems(board, active ? selection : new Set([item.key]), event.key === 'ArrowUp' ? -1 : 1);
              if (!next) return;
              if (standalone) stepped.current = event.currentTarget;
              onChange(next);
            }}
          >
            {active ? (
              <CheckIcon
                aria-hidden="true"
                className={`absolute size-5 rounded-full bg-primary p-0.5 text-primary-foreground ${choice ? 'end-1 top-1/2 -translate-y-1/2' : 'end-0 top-0'}`}
              />
            ) : null}
          </Button>
        ) : null}
      </div>
    );
  }

  function cellItems(cell: number) {
    const items = cell < 0 ? pool : cells[cell]!;
    const ranking = cell === 0 && board.kind === 'ranking';
    const target = destinationName(board, cell);
    const place =
      selection.size > 0 &&
      (!placementOnly || cell !== -1 || board.items.some((item) => selection.has(item.key) && item.cell >= 0));
    const action = place ? m.board_layout_place({ name: target }) : m.board_layout_add({ name: target });
    const highlight = hover?.cell === cell ? 'bg-primary/10 ring-2 ring-inset ring-primary' : '';
    return (
      <div
        role="group"
        aria-label={target}
        data-board-cell={cell}
        className={cn(
          'flex min-h-14 min-w-0 flex-1 items-center p-2',
          highlight,
          ranking ? 'flex-col' : 'flex-wrap',
          ranking && standalone && !board.items.length && 'hidden',
          ranking &&
            standalone &&
            board.items.length > 0 &&
            !items.length &&
            !place &&
            'rounded-md border border-dashed border-input',
          ranking && !placementOnly && !standalone && 'divide-y',
          standalone && ranking && 'px-0',
          ranking && placementOnly && !items.length && !place && 'rounded-md border border-dashed border-input',
          (matrix || grid) && 'justify-center',
        )}
        style={{ gap: board.gap }}
        onDragOver={(event) => {
          if (!dragging.current) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          const next = dropTarget(event, cell, ranking);
          setHover((previous) =>
            previous?.cell === cell && previous.anchor === next.anchor && previous.after === next.after
              ? previous
              : next,
          );
        }}
        onDragLeave={(event) => {
          if (
            dragging.current &&
            !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))
          )
            setHover(null);
        }}
        onDrop={(event) => {
          if (!dragging.current) return;
          event.preventDefault();
          event.stopPropagation();
          move(dropTarget(event, cell, ranking), dragging.current);
          finishDrag();
        }}
      >
        {items.map((item, index) => entry(item, index, ranking))}
        {onChange && (place || (onAdd && !full && !(standalone && (ranking || cell === -1)))) ? (
          <Button
            type="button"
            size={placementOnly && ranking ? 'sm' : 'icon'}
            variant={place ? 'secondary' : 'ghost'}
            aria-label={action}
            title={action}
            className={cn(
              'border border-dashed border-input',
              placementOnly && ranking
                ? 'ui-control-sm w-full'
                : ['ui-touch-target', !items.length && 'w-full max-w-32'],
            )}
            onClick={() => (place ? move({ cell }) : onAdd?.(cell))}
          >
            {place ? <CornerDownLeftIcon aria-hidden="true" /> : <PlusIcon aria-hidden="true" />}
            {placementOnly && ranking ? action : null}
          </Button>
        ) : items.length === 0 && !(standalone && ranking) ? (
          <span aria-hidden="true" className="mx-auto text-muted-foreground">
            —
          </span>
        ) : null}
      </div>
    );
  }

  const header = (kind: 'rows' | 'columns' | 'slots', index: number) => (
    <BoardLabel board={board} kind={kind} index={index} update={placementOnly ? undefined : onChange} />
  );
  const columns = `${matrix ? 'minmax(4rem, 18%) ' : ''}repeat(${span}, minmax(4.5rem, 1fr))`;
  const unplaced =
    (onChange && (!standalone || selection.size > 0)) || pool.length ? (
      <div className="space-y-2 border-t pt-3">
        <div className="font-medium">
          {m.board_layout_pool()} <span className="ms-1 text-muted-foreground tabular-nums">{pool.length}</span>
        </div>
        {cellItems(-1)}
        {onChange && !placementOnly && !standalone ? <TextCandidate board={board} update={onChange} /> : null}
      </div>
    ) : null;
  return (
    <div
      role="group"
      data-board-layout={board.kind}
      aria-label={name}
      className="min-w-0 max-w-full space-y-2 text-sm leading-snug wrap-anywhere"
    >
      {onChange ? (
        <>
          {!placementOnly && !standalone ? (
            <Input
              maxLength={160}
              aria-label={m.board_layout_title()}
              placeholder={m.board_layout_title()}
              className="font-semibold"
              value={board.title}
              onChange={(event) => onChange({ ...board, title: event.currentTarget.value })}
            />
          ) : null}
          {standalone ? <TextCandidate board={board} update={onChange} direct /> : null}
          {!standalone || board.items.length ? (
            <PlacementTools
              rankFinder={
                candidate && cells[0]!.some((entry) => entry !== candidate) ? (
                  <RankFinder
                    key={candidate.key}
                    item={candidate}
                    selected={single}
                    ranked={cells[0]!}
                    pool={pool}
                    renderItem={renderItem}
                    place={(before) => {
                      placed.current = true;
                      onChange(placeItems(board, selection, before ? { cell: 0, anchor: before.key } : { cell: 0 }));
                    }}
                  />
                ) : null
              }
              standalone={standalone}
              placementOnly={placementOnly}
              board={board}
              selected={selection}
              select={select}
              move={(cell) => move({ cell })}
              update={(next) => {
                stepped.current = single.current;
                onChange(next);
              }}
            />
          ) : null}
        </>
      ) : actions ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="me-auto text-base font-bold">{name}</div>
          {actions}
        </div>
      ) : board.title.trim() ? (
        <div className="text-base font-bold">{board.title}</div>
      ) : null}
      {placementOnly ? unplaced : null}
      {placementOnly && board.kind === 'ranking' ? (
        <div className="border-t pt-3 font-medium">
          {m.board_layout_ranked()} <span className="ms-1 text-muted-foreground tabular-nums">{cells[0]!.length}</span>
        </div>
      ) : null}
      {matrix || grid ? (
        <div
          className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg"
          tabIndex={0}
          role="region"
          aria-label={name}
        >
          <div
            role="table"
            aria-label={name}
            className="grid gap-px bg-border"
            style={{ gridTemplateColumns: columns, minWidth: `${span * 4.5 + (matrix ? 4 : 0)}rem` }}
          >
            {matrix ? (
              <div role="row" className="contents">
                <div role="columnheader" className="bg-muted" />
                {board.columns.map((_, index) => (
                  <div role="columnheader" className="bg-muted" key={index}>
                    {header('columns', index)}
                  </div>
                ))}
              </div>
            ) : null}
            {board.rows.map((_, row) => (
              <div role="row" key={row} className="contents">
                {matrix ? (
                  <div role="rowheader" className="sticky start-0 z-10 bg-muted">
                    {header('rows', row)}
                  </div>
                ) : null}
                {board.columns.map((_, column) => {
                  const cell = row * span + column;
                  return (
                    <div role="cell" key={column} className="flex min-w-0 flex-col bg-background">
                      {grid ? <div>{header('slots', cell)}</div> : null}
                      {cellItems(cell)}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ) : board.kind === 'tier' ? (
        <div className="divide-y overflow-hidden rounded-lg bg-muted/40">
          {board.rows.map((_, row) => (
            <div key={row} className="grid min-w-0 grid-cols-[clamp(4.5rem,18%,7rem)_1fr]">
              {header('rows', row)}
              {cellItems(row)}
            </div>
          ))}
        </div>
      ) : (
        cellItems(0)
      )}
      {onChange && !placementOnly ? <Dimensions board={board} update={onChange} /> : null}
      {!placementOnly ? unplaced : null}
    </div>
  );
}

import { boardItemLimit, type BoardItem, type BoardLayoutKind, type SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { CheckIcon, CornerDownLeftIcon, PlusIcon } from 'lucide-react';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { BoardLabel, destinationName, Dimensions } from './layout-labels';
import { groupedItems, placeItems, stepItems, tierPalette, type Destination } from './layout-model';
import { PlacementTools, TextCandidate } from './layout-tools';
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
  const [hover, setHover] = useState<Destination | null>(null);
  const { cells, pool } = groupedItems(board);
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
        className={`relative flex min-w-0 max-w-full ${onChange ? 'min-h-8 min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11' : ''} items-center gap-2 border-primary ${marker} ${ranking ? 'w-full py-1' : ''}`}
      >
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
            aria-pressed={active}
            title={title}
            className={`absolute inset-0 size-full cursor-grab rounded-md p-0 hover:bg-primary/10 active:cursor-grabbing ${active ? 'bg-primary/10 ring-2 ring-primary ring-inset' : ''}`}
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
              if (next) onChange(next);
            }}
          >
            {active ? (
              <CheckIcon
                aria-hidden="true"
                className="absolute end-0 top-0 size-5 rounded-full bg-primary p-0.5 text-primary-foreground"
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
    const place = selection.size > 0;
    const action = place ? m.board_layout_place({ name: target }) : m.board_layout_add({ name: target });
    const highlight = hover?.cell === cell ? 'bg-primary/10 ring-2 ring-inset ring-primary' : '';
    return (
      <div
        role="group"
        aria-label={target}
        data-board-cell={cell}
        className={`flex min-h-14 min-w-0 flex-1 items-center p-2 ${highlight} ${ranking ? 'flex-col divide-y' : 'flex-wrap'} ${matrix || grid ? 'justify-center' : ''}`}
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
        {onChange && (place || (onAdd && !full)) ? (
          <Button
            type="button"
            size="icon"
            variant={place ? 'secondary' : 'ghost'}
            aria-label={action}
            title={action}
            className={`border border-dashed border-input pointer-coarse:size-11 ${items.length ? '' : 'w-full max-w-32'}`}
            onClick={() => (place ? move({ cell }) : onAdd?.(cell))}
          >
            {place ? <CornerDownLeftIcon aria-hidden="true" /> : <PlusIcon aria-hidden="true" />}
          </Button>
        ) : items.length === 0 ? (
          <span aria-hidden="true" className="mx-auto text-muted-foreground">
            —
          </span>
        ) : null}
      </div>
    );
  }

  const header = (kind: 'rows' | 'columns' | 'slots', index: number) => (
    <BoardLabel board={board} kind={kind} index={index} update={onChange} />
  );
  const columns = `${matrix ? 'minmax(4rem, 18%) ' : ''}repeat(${span}, minmax(4.5rem, 1fr))`;
  return (
    <section
      data-board-layout={board.kind}
      aria-label={name}
      className="min-w-0 max-w-full space-y-2 text-sm leading-snug wrap-anywhere"
    >
      {onChange ? (
        <>
          <Input
            maxLength={160}
            aria-label={m.board_layout_title()}
            placeholder={m.board_layout_title()}
            className="font-semibold pointer-coarse:min-h-11"
            value={board.title}
            onChange={(event) => onChange({ ...board, title: event.currentTarget.value })}
          />
          <PlacementTools
            board={board}
            selected={selection}
            select={select}
            move={(cell) => move({ cell })}
            update={onChange}
          />
        </>
      ) : board.title.trim() ? (
        <div className="text-base font-bold">{board.title}</div>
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
      {onChange ? <Dimensions board={board} update={onChange} /> : null}
      {onChange || pool.length ? (
        <div className="space-y-2 border-t pt-3">
          <div className="font-medium">
            {m.board_layout_pool()} <span className="ms-1 text-muted-foreground tabular-nums">{pool.length}</span>
          </div>
          {cellItems(-1)}
          {onChange ? <TextCandidate board={board} update={onChange} /> : null}
        </div>
      ) : null}
    </section>
  );
}

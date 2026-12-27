import {
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { cn } from '../utils.ts';
import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react';
import { Button } from '../shadcn/button.tsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../shadcn/table.tsx';
import { Cover, type CoverProps } from './cover.tsx';
import { independentControlsClassName, independentControlSelector } from './content-interaction.ts';
import type { ShelfSelectionProps } from './shelf-list.tsx';
import { Checkbox } from '../shadcn/checkbox.tsx';
import { Field } from '../shadcn/field.tsx';

export type ShelfColumnId =
  | 'cover'
  | 'title'
  | 'creator'
  | 'type'
  | 'status'
  | 'progress'
  | 'rating'
  | 'added'
  | 'started'
  | 'finished'
  | 'lastActivity';
export interface ShelfColumn {
  id: ShelfColumnId;
  label: string;
  visible: boolean;
  sortable?: boolean;
}
export const defaultShelfColumns: ShelfColumn[] = (
  [
    'cover',
    'title',
    'creator',
    'type',
    'status',
    'progress',
    'rating',
    'added',
    'started',
    'finished',
    'lastActivity',
  ] as const
).map((id) => ({
  id,
  label: '',
  visible: ['cover', 'title', 'type', 'status', 'progress', 'rating', 'lastActivity'].includes(id),
  sortable: id !== 'cover',
}));
export interface ShelfTableRow extends ShelfSelectionProps {
  id: string;
  href: string;
  title: ReactNode;
  primaryLinkLabel?: string;
  titleLang?: string;
  /** Compact identifying context, separate from the title link and personal columns. */
  titleContext?: ReactNode;
  cover: Omit<CoverProps, 'size'>;
  selectLabel?: string;
  creator?: ReactNode;
  type?: ReactNode;
  status?: ReactNode;
  progress?: ReactNode;
  rating?: ReactNode;
  added?: ReactNode;
  started?: ReactNode;
  finished?: ReactNode;
  lastActivity?: ReactNode;
  actions?: ReactNode;
}
type Direction = 'asc' | 'desc';

function isDate(id: ShelfColumnId) {
  return id === 'added' || id === 'started' || id === 'finished' || id === 'lastActivity';
}

// Reflow the same cells in narrower shelves. Below 58rem the dates get their own line.
// Below 34rem keep the first line for identification and actions, followed by the other facts.
function cellClass(id: ShelfColumnId) {
  if (id === 'cover') return 'w-px @max-[58rem]/shelf:w-auto';
  if (id === 'title') return 'min-w-36 wrap-anywhere @max-[58rem]/shelf:min-w-0 @max-[58rem]/shelf:flex-[1.6]';
  if (isDate(id))
    return 'text-end tabular-nums [&_time]:whitespace-nowrap @max-[58rem]/shelf:order-4 @max-[58rem]/shelf:flex-1 @max-[34rem]/shelf:basis-[30%] @max-[58rem]/shelf:text-start @max-[58rem]/shelf:text-[13px]';
  return cn(
    'wrap-anywhere @max-[58rem]/shelf:order-2 @max-[58rem]/shelf:flex-1 @max-[34rem]/shelf:basis-[30%]',
    id === 'progress' && '@min-[58rem]/shelf:min-w-28',
    id === 'status' && '@min-[58rem]/shelf:min-w-24',
    id === 'type' && '@min-[58rem]/shelf:min-w-18',
  );
}

/** An editable shelf table built on shadcn table; shadcn has no shelf-specific table. */
export function ShelfTable({
  rows,
  columns,
  sort,
  actionsLabel,
  narrowDates,
  selection,
  onSort,
}: {
  rows: ShelfTableRow[];
  columns: ShelfColumn[];
  actionsLabel?: string;
  /** A surrounding sort control and per-row details supply the remaining dates on narrow shelves. */
  narrowDates?: 'current' | 'all';
  /** Checkbox-only selection keeps the title and adjacent controls independent. */
  selection?: { label: string; trigger: 'row' | 'checkbox' };
  sort?: { field: ShelfColumnId; direction: Direction };
  onSort: (field: ShelfColumnId, direction: Direction) => void;
}) {
  const visible = columns.filter((column) => column.visible);
  const dates = visible.filter(({ id }) => isDate(id));
  const comparison =
    dates.find(({ id }) => id === sort?.field) ?? dates.find(({ id }) => id === 'lastActivity') ?? dates[0];
  const hasSelection = rows.some((row) => row.selectable);
  const hasActions = rows.some((row) => row.actions != null);
  const table = useRef<HTMLTableElement>(null);
  const [fits, setFits] = useState(false);
  // The shadcn overflow container would otherwise capture sticky positioning even
  // when there is no horizontal overflow. Keep its scrolling for wider tables.
  useLayoutEffect(() => {
    const element = table.current;
    const viewport = element?.parentElement;
    if (!element || !viewport || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setFits(element.scrollWidth <= viewport.clientWidth));
    observer.observe(element);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);
  return (
    <div className={cn('@container/shelf isolate', fits && '[&>[data-slot=table-container]]:overflow-visible')}>
      <Table ref={table} role="table" className="@max-[58rem]/shelf:block">
        <TableHeader
          role="rowgroup"
          className={cn(
            'sticky top-[var(--shelf-header-top,0px)] z-30 bg-background shadow-[0_1px_var(--border)]',
            narrowDates ? '@max-[58rem]/shelf:sr-only' : '@max-[58rem]/shelf:static @max-[58rem]/shelf:block',
          )}
        >
          <TableRow role="row" className="@max-[58rem]/shelf:flex @max-[58rem]/shelf:flex-wrap">
            {hasSelection && (
              <TableHead role="columnheader" scope="col" className="w-10 px-0 @max-[58rem]/shelf:sr-only">
                <span className="sr-only">{selection?.label}</span>
              </TableHead>
            )}
            {visible.map((column) => (
              <TableHead
                key={column.id}
                data-shelf-column={column.id}
                scope="col"
                role="columnheader"
                className={cn(
                  'px-1.5 text-[13px] whitespace-normal',
                  isDate(column.id) && 'text-end',
                  column.sortable ? 'px-0 @max-[58rem]/shelf:h-auto' : '@max-[58rem]/shelf:sr-only',
                )}
                aria-sort={
                  sort?.field === column.id ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined
                }
              >
                {column.sortable ? (
                  <>
                    {narrowDates && <span className="hidden @max-[58rem]/shelf:inline">{column.label}</span>}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={cn(
                        'ui-touch-target h-auto min-h-8 gap-1 px-1.5 py-1 text-[13px] whitespace-nowrap',
                        narrowDates && '@max-[58rem]/shelf:hidden',
                        sort?.field === column.id && '@max-[58rem]/shelf:bg-muted',
                      )}
                      onClick={() =>
                        onSort(column.id, sort?.field === column.id && sort.direction === 'asc' ? 'desc' : 'asc')
                      }
                    >
                      {column.label}
                      {sort?.field === column.id && (
                        <span data-slot="shelf-sort-direction" data-direction={sort.direction} aria-hidden="true">
                          {sort.direction === 'asc' ? <ArrowUpIcon /> : <ArrowDownIcon />}
                        </span>
                      )}
                    </Button>
                  </>
                ) : (
                  column.label
                )}
              </TableHead>
            ))}
            {hasActions && (
              <TableHead
                role="columnheader"
                scope="col"
                className="w-px px-1.5 text-end text-[13px] @max-[58rem]/shelf:sr-only"
              >
                {actionsLabel}
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody
          role="rowgroup"
          className="@max-[58rem]/shelf:block @min-[58rem]/shelf:[&_:focus]:scroll-mt-[calc(var(--shelf-header-top,0px)+3.5rem)]"
        >
          {rows.map((row) => {
            const selectRow = row.selectable && selection?.trigger !== 'checkbox';
            const select = (event: MouseEvent) => {
              row.onSelectedChange?.(!row.selected);
              row.onSelect?.(event);
            };
            return (
              <TableRow
                key={row.id}
                role="row"
                className="@max-[58rem]/shelf:flex @max-[58rem]/shelf:flex-wrap @max-[58rem]/shelf:items-center @max-[58rem]/shelf:py-1 @max-[34rem]/shelf:before:order-1 @max-[34rem]/shelf:before:basis-full @max-[58rem]/shelf:after:order-3 @max-[58rem]/shelf:after:basis-full"
                data-state={row.selected ? 'selected' : undefined}
                onClick={
                  selectRow
                    ? (event) => {
                        if (!(event.target as Element).closest(independentControlSelector)) select(event);
                      }
                    : undefined
                }
              >
                {hasSelection && (
                  <TableCell role="cell" className="w-10 px-0 py-2 @max-[58rem]/shelf:w-auto">
                    {row.selectable && (
                      <Field orientation="horizontal" className="ui-touch-target w-10 justify-center">
                        <Checkbox
                          className="max-md:after:-inset-[15px] pointer-coarse:after:-inset-[15px]"
                          aria-label={row.selectLabel}
                          checked={!!row.selected}
                          onCheckedChange={(checked) => row.onSelectedChange?.(checked === true)}
                          onClick={(event) => row.onSelect?.(event)}
                        />
                      </Field>
                    )}
                  </TableCell>
                )}
                {visible.map(({ id, label }) => (
                  <TableCell
                    key={id}
                    role="cell"
                    data-shelf-column={id}
                    className={cn(
                      'min-w-0 max-w-sm px-1.5 py-2 whitespace-normal @max-[58rem]/shelf:max-w-none @max-[58rem]/shelf:py-1',
                      cellClass(id),
                      narrowDates === 'current' &&
                        isDate(id) &&
                        (id === comparison?.id
                          ? '@max-[58rem]/shelf:order-2 @max-[58rem]/shelf:flex-none @max-[58rem]/shelf:basis-auto @max-[22rem]/shelf:order-4 @max-[22rem]/shelf:basis-full @max-[22rem]/shelf:[&>span]:inline'
                          : '@max-[58rem]/shelf:hidden'),
                      narrowDates &&
                        (id === 'type' || id === 'status' || id === 'progress') &&
                        '@max-[34rem]/shelf:basis-0',
                      narrowDates && id === 'type' && '@max-[34rem]/shelf:flex-[0.7] @max-[34rem]/shelf:text-xs',
                      narrowDates &&
                        id === 'status' &&
                        'min-w-30 @max-[58rem]/shelf:min-w-[min(100%,7.5rem)] @max-[34rem]/shelf:flex-[1.45]',
                      independentControlsClassName,
                    )}
                  >
                    {id === 'cover' ? (
                      <div className="w-11">
                        <Cover {...row.cover} size="fill" decorative />
                      </div>
                    ) : id === 'title' ? (
                      <>
                        {row.href ? (
                          <a
                            className={`ui-touch-target inline-flex max-w-full items-center rounded-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${selectRow ? '' : 'text-destination hover:bg-accent'}`}
                            href={row.href}
                            aria-label={row.primaryLinkLabel}
                            lang={row.titleLang}
                            onClick={
                              selectRow
                                ? (event) => {
                                    event.preventDefault();
                                    select(event);
                                  }
                                : undefined
                            }
                          >
                            {row.title}
                          </a>
                        ) : (
                          row.title
                        )}
                        {row.titleContext}
                      </>
                    ) : (
                      <>
                        {isDate(id) && (
                          <span
                            aria-hidden="true"
                            className="me-2 hidden text-xs whitespace-normal text-muted-foreground @max-[58rem]/shelf:inline-block @max-[34rem]/shelf:block"
                          >
                            {label}
                          </span>
                        )}
                        {row[id]}
                      </>
                    )}
                  </TableCell>
                ))}
                {hasActions && (
                  <TableCell
                    role="cell"
                    data-shelf-actions=""
                    className="w-px px-1.5 py-1 @max-[58rem]/shelf:order-3 @max-[58rem]/shelf:w-auto @max-[34rem]/shelf:order-none"
                  >
                    <div className="ms-auto flex w-max items-center justify-end gap-1">{row.actions}</div>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

type PickerConfiguration = {
  schema: string;
  visit: object;
  columns: ShelfColumn[];
  onColumnsChange: (columns: ShelfColumn[]) => void;
};
type PickerGesture =
  | {
      mode: 'drag';
      schema: string;
      visit: object;
      columnId: ShelfColumnId;
      columns: ShelfColumn[];
      onColumnsChange: (columns: ShelfColumn[]) => void;
      source: HTMLLIElement;
      dragToken: string;
    }
  | {
      mode: 'touch';
      schema: string;
      visit: object;
      columnId: ShelfColumnId;
      columns: ShelfColumn[];
      onColumnsChange: (columns: ShelfColumn[]) => void;
      source: HTMLSpanElement;
      pointerId: number;
      startedAt: number;
    };

const shelfColumnDragType = 'application/x-rezics-shelf-column';

function columnSchema(columns: ShelfColumn[]) {
  return JSON.stringify(columns.map(({ id, visible }) => [id, visible]));
}

function reorderColumns(columns: ShelfColumn[], fromId: string, toId: string) {
  const from = columns.findIndex((column) => column.id === fromId);
  const to = columns.findIndex((column) => column.id === toId);
  if (from < 0 || to < 0 || from === to || columns[from]?.visible !== columns[to]?.visible) return null;
  const next = [...columns];
  const [item] = next.splice(from, 1);
  if (!item) return null;
  next.splice(to, 0, item);
  return next;
}

function columnAtPoint(root: HTMLDivElement, x: number, y: number) {
  const item = root.ownerDocument.elementFromPoint(x, y)?.closest<HTMLElement>('[data-column-id]');
  if (!item || !root.isConnected || !root.contains(item) || item.closest('[data-shelf-column-picker]') !== root)
    return null;
  return item.dataset.columnId ?? null;
}

/** Column visibility and ordering controls; shadcn has no shelf column picker. */
export function ShelfColumnPicker({
  columns,
  onColumnsChange,
  labels,
}: {
  columns: ShelfColumn[];
  onColumnsChange: (columns: ShelfColumn[]) => void;
  labels: { visible: string; hidden: string; show: string; hide: string; moveUp: string; moveDown: string };
}) {
  const schema = columnSchema(columns);
  const configuration = useRef<PickerConfiguration>({
    schema,
    visit: {},
    columns,
    onColumnsChange,
  });
  const [visit, setVisit] = useState(() => configuration.current.visit);
  const gesture = useRef<PickerGesture | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      gesture.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const current = configuration.current;
    if (current.schema !== schema) {
      const nextVisit = {};
      configuration.current = { schema, visit: nextVisit, columns, onColumnsChange };
      gesture.current = null;
      setVisit(nextVisit);
      return;
    }
    current.columns = columns;
    current.onColumnsChange = onColumnsChange;
    const active = gesture.current;
    if (active?.visit === current.visit) {
      active.columns = columns;
      active.onColumnsChange = onColumnsChange;
    }
  }, [schema, columns, onColumnsChange]);

  const currentConfiguration = () => {
    const current = configuration.current;
    if (!mounted.current || visit !== current.visit || schema !== current.schema) return null;
    return current;
  };

  const isCurrentGesture = (active: PickerGesture, current: PickerConfiguration) =>
    active.visit === current.visit && active.schema === current.schema;

  const changeColumns = (next: ShelfColumn[]) => {
    const current = currentConfiguration();
    if (!current) return;
    gesture.current = null;
    current.onColumnsChange(next);
  };

  const move = (fromId: string, toId: string) => {
    const current = currentConfiguration();
    if (!current) return;
    const next = reorderColumns(current.columns, fromId, toId);
    if (next) changeColumns(next);
  };

  const startTouch = (event: ReactPointerEvent<HTMLSpanElement>, columnId: ShelfColumnId) => {
    const current = currentConfiguration();
    if (!current || event.pointerType !== 'touch') return;
    const active: PickerGesture = {
      mode: 'touch',
      schema: current.schema,
      visit: current.visit,
      columnId,
      columns: current.columns,
      onColumnsChange: current.onColumnsChange,
      source: event.currentTarget,
      pointerId: event.pointerId,
      startedAt: event.timeStamp,
    };
    gesture.current = active;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      if (gesture.current === active) gesture.current = null;
    }
  };

  const endTouch = (event: ReactPointerEvent<HTMLSpanElement>, drop: boolean) => {
    const current = currentConfiguration();
    const active = gesture.current;
    if (
      !current ||
      !active ||
      active.mode !== 'touch' ||
      event.pointerType !== 'touch' ||
      active.pointerId !== event.pointerId ||
      active.source !== event.currentTarget ||
      event.timeStamp < active.startedAt ||
      !isCurrentGesture(active, current)
    )
      return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId) === false) {
      if (gesture.current === active) gesture.current = null;
      return;
    }
    gesture.current = null;
    if (!drop) return;
    const targetId = root.current && columnAtPoint(root.current, event.clientX, event.clientY);
    if (!targetId) return;
    const next = reorderColumns(active.columns, active.columnId, targetId);
    if (next) active.onColumnsChange(next);
  };

  const startDrag = (event: ReactDragEvent<HTMLLIElement>, columnId: ShelfColumnId) => {
    const current = currentConfiguration();
    if (!current) return;
    const dragToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(shelfColumnDragType, dragToken);
    gesture.current = {
      mode: 'drag',
      schema: current.schema,
      visit: current.visit,
      columnId,
      columns: current.columns,
      onColumnsChange: current.onColumnsChange,
      source: event.currentTarget,
      dragToken,
    };
  };

  const endDrag = (event: ReactDragEvent<HTMLLIElement>, columnId: ShelfColumnId) => {
    const current = currentConfiguration();
    const active = gesture.current;
    if (
      current &&
      active?.mode === 'drag' &&
      active.source === event.currentTarget &&
      active.columnId === columnId &&
      event.dataTransfer.getData(shelfColumnDragType) === active.dragToken &&
      isCurrentGesture(active, current) &&
      gesture.current === active
    )
      gesture.current = null;
  };

  const dropOn = (event: ReactDragEvent<HTMLLIElement>, targetId: ShelfColumnId) => {
    event.preventDefault();
    const current = currentConfiguration();
    const active = gesture.current;
    if (
      !current ||
      !active ||
      active.mode !== 'drag' ||
      event.dataTransfer.getData(shelfColumnDragType) !== active.dragToken ||
      !isCurrentGesture(active, current)
    )
      return;
    gesture.current = null;
    const next = reorderColumns(active.columns, active.columnId, targetId);
    if (next) active.onColumnsChange(next);
  };

  return (
    <div ref={root} data-shelf-column-picker className="min-w-0 space-y-4">
      {[true, false].map((visible) => (
        <section key={String(visible)}>
          <h3 className="mb-2 min-w-0 max-w-full whitespace-normal break-words text-sm font-semibold">
            {visible ? labels.visible : labels.hidden}
          </h3>
          <ul className="min-w-0 space-y-1">
            {columns
              .filter((column) => column.visible === visible)
              .map((column) => {
                const index = columns.indexOf(column);
                const peers = columns.filter((c) => c.visible === visible);
                const position = peers.indexOf(column);
                return (
                  <li
                    key={column.id}
                    data-column-id={column.id}
                    draggable
                    onDragStart={(event) => startDrag(event, column.id)}
                    onDragEnd={(event) => endDrag(event, column.id)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => dropOn(event, column.id)}
                    className="flex min-w-0 flex-wrap items-center gap-1 rounded-md border p-1"
                  >
                    <span
                      className="ui-touch-target flex flex-1 touch-none items-center whitespace-normal wrap-anywhere px-2 text-sm"
                      onPointerDown={(event) => startTouch(event, column.id)}
                      onPointerUp={(event) => endTouch(event, true)}
                      onPointerCancel={(event) => endTouch(event, false)}
                      onLostPointerCapture={(event) => endTouch(event, false)}
                    >
                      {column.label}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ui-control-sm text-left"
                      onClick={() => {
                        const current = currentConfiguration();
                        if (!current) return;
                        changeColumns(
                          current.columns.map((c) => (c.id === column.id ? { ...c, visible: !visible } : c)),
                        );
                      }}
                    >
                      {visible ? labels.hide : labels.show}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="ui-touch-target"
                      aria-label={`${labels.moveUp} ${column.label}`}
                      disabled={position === 0}
                      onClick={() => move(column.id, peers[position - 1]!.id)}
                    >
                      <ArrowUpIcon aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="ui-touch-target"
                      aria-label={`${labels.moveDown} ${column.label}`}
                      disabled={position === peers.length - 1}
                      onClick={() => move(column.id, peers[position + 1]!.id)}
                    >
                      <ArrowDownIcon aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}

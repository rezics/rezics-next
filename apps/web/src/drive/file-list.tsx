import type { DriveNode, DriveRequest } from '@rezics/operations/drive';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { ListPageCheckbox, useListSelection } from '@rezics/ui/selectable-list';
import { Button } from '@rezics/ui/shadcn/button';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ListToolbar, ToolbarButton } from '@rezics/ui/toolbar';
import {
  ArrowUpDown,
  ArrowUpFromLine,
  ChevronDown,
  ChevronUp,
  CirclePlus,
  Clipboard as Paste,
  Copy,
  Ellipsis,
  FolderPlus,
  AlignJustify,
  ListChecks,
  ListX,
  RotateCcw,
  Scissors,
  Share,
  TextCursorInput,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { ConfirmSelection, copies, Rename, type Clipboard, type useFileBatch } from './file-actions';
import { useDrive } from './state';
import { useUploadPicker } from './transfers';

type Sort = NonNullable<DriveRequest['list']['sort']>;
export type Order = { sort: Sort; direction: 'asc' | 'desc' };
type Panel = { op: 'create' } | { op: 'rename' | 'share' | 'trash'; nodes: DriveNode[] };

// A refreshed row cannot inherit a selection made against a different revision.
export function selectionId(node: DriveNode) {
  return node.id + '/' + node.revision;
}
type Selection = ReturnType<typeof useListSelection>;
type Command = {
  label: string;
  icon: LucideIcon;
  disabled: boolean;
  onSelect: () => void;
  shortcut?: string;
  secondary?: boolean;
};

function intent({ label, icon: Icon, onSelect, disabled }: Command): MenuEntry {
  return { type: 'item', label, icon: <Icon />, onSelect, disabled };
}

function Divider() {
  return <span aria-hidden className="mx-0.5 hidden h-8 w-px shrink-0 bg-border/70 md:block" />;
}

function IconCommand({ label, icon: Icon, onSelect, disabled }: Command) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onSelect}
      className="ui-control-sm min-h-9 w-10 rounded-md text-foreground/80 disabled:opacity-40 md:mx-0.5 md:h-9 [&_svg]:size-[18px] [&_svg]:stroke-[1.45] [&_svg_path:last-child]:stroke-sky-600 dark:[&_svg_path:last-child]:stroke-sky-400"
    >
      <Icon aria-hidden className={Icon === Scissors ? '-rotate-90 [&_circle]:stroke-sky-600' : undefined} />
    </Button>
  );
}

export type FileBrowser = {
  order: Order;
  sort: (order: Order) => void;
  grid: boolean;
  layout: (grid: boolean) => void;
  clipboard: Clipboard | undefined;
  clip: (value?: Clipboard) => void;
  batch: ReturnType<typeof useFileBatch>;
};

export function FileList({
  items,
  parentId,
  project,
  trash,
  search,
  order,
  sort,
  grid,
  layout,
  clipboard,
  clip,
  batch,
  create,
  children,
}: FileBrowser & {
  items: DriveNode[];
  parentId: string | null;
  project: string | null;
  trash: boolean;
  search: boolean;
  create: (close: () => void) => ReactNode;
  children: (selection: Selection) => ReactNode;
}) {
  const { can } = useDrive();
  const frame = useRef<HTMLDivElement>(null);
  const [width, measure] = useState(0);
  useLayoutEffect(() => {
    const host = frame.current!;
    const observer = new ResizeObserver(() => measure(host.clientWidth));
    measure(host.clientWidth);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  const overflow = (item: Command) => (width < 510 && item.secondary) || (width < 310 && item.shortcut === 'c');
  const picker = useUploadPicker({ parentId });
  const selection = useListSelection(items.map(selectionId));
  const selected = items.filter((node) => selection.isSelected(selectionId(node)));
  const [panel, setPanel] = useState<Panel>();
  const editable = can('write');
  const hasFiles = selected.length > 0 && selected.every((node) => node.version);
  const destination = !trash && !search;
  const newEntries: MenuEntry[] = [];
  if (destination && editable)
    newEntries.push({
      type: 'item',
      label: !parentId && can('publish') ? m.drive_new() : m.drive_folder(),
      icon: <FolderPlus />,
      onSelect: () => setPanel({ op: 'create' }),
    });
  if (destination && can('upload'))
    newEntries.push({
      type: 'item',
      label: picker.label,
      icon: <ArrowUpFromLine />,
      onSelect: picker.open,
      disabled: picker.disabled,
    });

  const close = () => {
    setPanel(undefined);
    requestAnimationFrame(() => frame.current?.focus({ preventScroll: true }));
  };
  useLayoutEffect(() => {
    if (clipboard && document.activeElement === document.body) frame.current?.focus({ preventScroll: true });
  }, [clipboard]);
  useLayoutEffect(() => {
    if (panel) frame.current?.scrollIntoView({ block: 'start' });
  }, [panel]);
  const start: typeof batch.start = (action, nodes) => {
    close();
    selection.exit();
    batch.start(action, nodes);
  };
  function remember(mode: Clipboard['mode']) {
    clip({ mode, nodes: selected });
    selection.exit();
  }
  function paste() {
    if (!clipboard) return;
    if (clipboard.mode === 'cut') start({ op: 'move', parentId }, clipboard.nodes);
    else picker.copy?.(copies(clipboard.nodes, parentId, items), parentId);
    clip();
    selection.exit();
  }
  const canPaste =
    destination &&
    clipboard &&
    (clipboard.mode === 'copy'
      ? can('upload') && !picker.disabled
      : editable &&
        clipboard.nodes.every(
          (node) => node.id !== parentId && node.parentId !== parentId && node.projectId === project,
        ));
  const commands: Command[] = [];
  if (!trash) {
    if (editable)
      commands.push({
        label: m.drive_cut(),
        icon: Scissors,
        disabled: !selected.length || selected.some((node) => node.kind === 'project'),
        onSelect: () => remember('cut'),
        shortcut: 'x',
        secondary: true,
      });
    if (can('upload'))
      commands.push({
        label: m.following_reading_copy(),
        icon: Copy,
        disabled: !hasFiles,
        onSelect: () => remember('copy'),
        shortcut: 'c',
      });
    if (editable || can('upload'))
      commands.push({ label: m.drive_paste(), icon: Paste, disabled: !canPaste, onSelect: paste, shortcut: 'v' });
    if (editable)
      commands.push({
        label: m.library_label_rename(),
        icon: TextCursorInput,
        disabled: selected.length !== 1,
        onSelect: () => setPanel({ op: 'rename', nodes: selected }),
        shortcut: 'F2',
        secondary: true,
      });
    if (can('share'))
      commands.push({
        label: m.thread_reading_share(),
        icon: Share,
        disabled: !hasFiles,
        onSelect: () => setPanel({ op: 'share', nodes: selected }),
        secondary: true,
      });
    if (editable)
      commands.push({
        label: m.knowledge_memo_move(),
        icon: Trash2,
        disabled: !selected.length,
        onSelect: () => setPanel({ op: 'trash', nodes: selected }),
        shortcut: 'Delete',
      });
  }
  const selectPage = m.collection_workbench_select_page();
  const clear = m.library_selection_clear();
  const more = commands.filter(overflow).map(intent);
  if (more.length) more.push({ type: 'separator' });
  more.push(
    {
      type: 'item',
      label: selectPage,
      icon: <ListChecks />,
      disabled: !items.length || selected.length === items.length,
      onSelect: selection.selectAll,
    },
    { type: 'item', label: clear, icon: <ListX />, disabled: !selected.length, onSelect: selection.exit },
  );
  if (clipboard) more.push({ type: 'item', label: m.drive_clipboard_clear(), icon: <X />, onSelect: () => clip() });

  function shortcut(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.altKey || event.repeat || !event.currentTarget.contains(event.target as Node))
      return;
    if (event.key === 'Escape' && panel) {
      event.preventDefault();
      close();
      return;
    }
    if (
      panel ||
      batch.busy ||
      (event.target as Element).closest('input,textarea,[contenteditable],[role="menu"],[role="dialog"]')
    )
      return;
    const modifier = event.ctrlKey || event.metaKey;
    const key = modifier ? event.key.toLowerCase() : event.key;
    if (modifier && key === 'a' && items.length) {
      event.preventDefault();
      selection.selectAll();
      return;
    }
    const command = commands.find(
      (entry) => !entry.disabled && entry.shortcut === key && modifier === (key.length === 1),
    );
    if (command) {
      event.preventDefault();
      command.onSelect();
    }
  }

  const options: { value: Sort; label: string }[] = [];
  if (!trash) options.push({ value: 'name', label: m.changes_name() });
  if (!search)
    options.push({ value: 'modified', label: trash ? m.drive_deleted() : m.library_entry_management_updated() });
  if (destination) options.push({ value: 'size', label: m.library_size() });
  const { direction } = order;
  const info = selected.length
    ? m.library_collection_selection_count({ count: selected.length })
    : clipboard
      ? (clipboard.mode === 'cut' ? m.drive_clipboard_move : m.drive_clipboard_copy)({ count: clipboard.nodes.length })
      : null;
  const disclosure =
    'min-h-9 rounded-md text-[13px] font-normal md:px-2.5 [&_span_svg]:size-[18px] [&_svg]:stroke-[1.5]';
  return (
    <div
      className="min-w-0 scroll-mt-(--shell-header-height) outline-none"
      ref={frame}
      tabIndex={-1}
      onKeyDown={shortcut}
    >
      <div
        className={panel ? '' : 'sticky top-(--shell-header-height) z-20 bg-background'}
        inert={!!panel || batch.busy}
      >
        {picker.input}
        <ListToolbar
          label={m.library_column_actions()}
          className="min-h-12 gap-x-0 border-y py-1 max-md:justify-between md:gap-x-1"
          filters={
            <>
              {newEntries.length > 0 && (
                <>
                  <Menu
                    title={m.drive_create()}
                    trigger={
                      <ToolbarButton
                        label={m.drive_create()}
                        icon={<CirclePlus />}
                        disclosure
                        compact
                        className={disclosure}
                      />
                    }
                    entries={newEntries}
                  />
                  <Divider />
                </>
              )}
              {commands.map((command) => (overflow(command) ? null : <IconCommand key={command.label} {...command} />))}
              {trash && editable && (
                <ToolbarButton
                  label={m.knowledge_memo_restore()}
                  icon={<RotateCcw />}
                  compact
                  disabled={!selected.length}
                  onClick={() => start({ op: 'restore' }, selected)}
                />
              )}
              {(commands.length > 0 || (trash && editable)) && <Divider />}
            </>
          }
          sort={
            <SortMenu
              icon={<ArrowUpDown />}
              label={m.drive_sort()}
              triggerLabel={m.drive_sort()}
              compact
              className={
                disclosure +
                ' [&_span_svg_path:last-child]:stroke-sky-600 dark:[&_span_svg_path:last-child]:stroke-sky-400'
              }
              options={options}
              value={order.sort}
              onValueChange={(value) => sort({ sort: value, direction })}
              direction={{
                value: direction,
                label: m.library_sort_direction(),
                ascending: m.sort_ascending(),
                descending: m.sort_descending(),
                onValueChange: (value) => sort({ ...order, direction: value }),
              }}
            />
          }
          view={
            <Menu
              title={m.library_view()}
              trigger={
                <ToolbarButton
                  label={m.library_view()}
                  icon={<AlignJustify />}
                  disclosure
                  compact
                  className={disclosure}
                />
              }
              entries={[
                {
                  type: 'radio',
                  label: m.library_view(),
                  value: grid ? 'grid' : 'list',
                  options: [
                    { value: 'list', label: m.library_layout_list() },
                    { value: 'grid', label: m.library_layout_grid() },
                  ],
                  onValueChange: (value) => layout(value === 'grid'),
                },
              ]}
            />
          }
          actions={
            <>
              <Divider />
              <Menu
                title={m.library_more()}
                trigger={
                  <Button
                    type="button"
                    aria-label={m.library_more()}
                    title={m.library_more()}
                    variant="ghost"
                    size="icon"
                    className="ui-control-sm min-h-9 w-10 rounded-md"
                  >
                    <Ellipsis aria-hidden className="size-[18px]" />
                  </Button>
                }
                entries={more}
              />
            </>
          }
        />
        {(items.length > 0 || info) && (
          <div className="flex min-h-10 items-center border-b text-xs text-muted-foreground">
            <span className="flex w-10 shrink-0 justify-center">
              <ListPageCheckbox label={selectPage} count={items.length} selection={selection} />
            </span>
            {info ? (
              <>
                <span role="status" className="grow px-1 text-foreground">
                  {info}
                </span>
                <IconCommand
                  label={selected.length ? clear : m.drive_clipboard_clear()}
                  icon={X}
                  disabled={false}
                  onSelect={() => (selected.length ? selection.exit() : clip())}
                />
              </>
            ) : grid ? (
              <span className="px-1">{selectPage}</span>
            ) : (
              <>
                {(['name', 'modified', 'size'] as const).map((field) => {
                  const option = options.find((o) => o.value === field);
                  const label =
                    field === 'name'
                      ? m.changes_name()
                      : field === 'modified'
                        ? trash
                          ? m.drive_deleted()
                          : m.library_entry_management_updated()
                        : m.catalogue_create_type() + ' / ' + m.library_size();
                  const Icon = direction === 'asc' ? ChevronUp : ChevronDown;
                  const align =
                    field === 'name'
                      ? 'grow ps-1'
                      : 'shrink-0 justify-end ' +
                        (field === 'modified' ? 'hidden w-40 sm:flex' : 'hidden w-28 sm:flex');
                  return (
                    <button
                      type="button"
                      key={field}
                      disabled={!option}
                      className={'flex items-center gap-1 py-2 enabled:hover:text-foreground ' + align}
                      aria-label={label}
                      onClick={() =>
                        sort({ sort: field, direction: order.sort === field && direction === 'asc' ? 'desc' : 'asc' })
                      }
                    >
                      {label}
                      {order.sort === field && <Icon aria-hidden className="size-3.5" />}
                    </button>
                  );
                })}
                <span className="hidden w-11 shrink-0 sm:block" />
              </>
            )}
          </div>
        )}
      </div>
      {panel &&
        (panel.op === 'create' ? (
          create(close)
        ) : panel.op === 'rename' ? (
          <Rename node={panel.nodes[0]!} close={close} />
        ) : (
          <ConfirmSelection {...panel} op={panel.op} start={start} close={close} />
        ))}
      <div inert={!!panel || batch.busy}>{children(selection)}</div>
    </div>
  );
}

import { useLayoutEffect, type MouseEvent, type ReactNode } from 'react';
import { useSelection } from '../hooks/use-selection.tsx';
import { Checkbox } from '../shadcn/checkbox.tsx';
import { cn } from '../utils.ts';
import { ListRow, ListRowControl } from './list-row.tsx';

const checkStyle = 'rounded-[4px] border-foreground/25';
type Selection = ReturnType<typeof useSelection<string>>;

/** Scope the range anchor and Select All to one ordered result. A refreshed page must never retain invisible targets. */
export function useListSelection(ids: readonly string[]) {
  const selection = useSelection({ ids });
  const { active, selected, exit } = selection;
  useLayoutEffect(() => {
    if (active && (!selected.size || Array.from(selected).some((id) => !ids.includes(id)))) exit();
  }, [active, selected, ids, exit]);
  return selection;
}

export function ListPageCheckbox({ selection, count, label }: { selection: Selection; count: number; label: string }) {
  const size = selection.selected.size;
  return (
    <Checkbox
      aria-label={label}
      title={label}
      disabled={!count}
      checked={count > 0 && size === count}
      indeterminate={size > 0 && size < count}
      className={cn(
        checkStyle,
        'data-indeterminate:before:h-0.5 data-indeterminate:before:w-2.5 data-indeterminate:before:bg-current data-indeterminate:[&_svg]:hidden',
      )}
      onCheckedChange={(checked) => (checked ? selection.selectAll() : selection.exit())}
    />
  );
}

/** Keep the checkbox, primary button and independent row actions as sibling controls. */
export function SelectableListRow({
  id,
  label,
  selection,
  open,
  children,
  actions,
  className,
  buttonClassName,
}: {
  id: string;
  label: string;
  selection: Selection;
  open: (event: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
  buttonClassName?: string;
}) {
  const selected = selection.isSelected(id);
  const bind = selection.bind(id);
  return (
    <ListRow className={cn('flex min-w-0 items-center before:ring-0', className)} forceOverlay={selected}>
      <ListRowControl className="flex size-10 shrink-0 items-center justify-center">
        <Checkbox
          aria-label={label}
          checked={selected}
          className={checkStyle}
          onCheckedChange={(_, { event }) => selection.toggle(id, { shift: 'shiftKey' in event && !!event.shiftKey })}
        />
      </ListRowControl>
      <button
        {...bind}
        type="button"
        className={cn(
          'list-row-overlay min-w-0 grow text-start select-none before:ring-0 focus-visible:outline-ring',
          buttonClassName,
        )}
        onClick={(event) => {
          bind.onClick(event);
          if (event.defaultPrevented) return;
          if (event.ctrlKey || event.metaKey) selection.toggle(id);
          else open(event);
        }}
        onKeyDown={(event) => {
          if (event.key === ' ') {
            event.preventDefault();
            selection.toggle(id, { shift: event.shiftKey });
          } else bind.onKeyDown(event);
        }}
      >
        {children}
      </button>
      {actions && <ListRowControl className="shrink-0">{actions}</ListRowControl>}
    </ListRow>
  );
}

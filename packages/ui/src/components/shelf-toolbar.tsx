import { useEffect, useRef, type ReactNode } from 'react';
import { choiceGroupClass, choiceItemClass, choiceToggleClass } from '../patterns/choice-controls.tsx';
import { Button } from '../shadcn/button.tsx';
import { ToggleGroup, ToggleGroupItem } from '../shadcn/toggle-group.tsx';
import { Menu } from './menu.tsx';
import { LayoutGridIcon, ListChecksIcon, ListIcon, ListFilterIcon, TableIcon, XIcon } from 'lucide-react';
import { ListToolbar, ToolbarButton } from './toolbar.tsx';
import { SortMenu } from './sort-selector.tsx';

type Option = { value: string; label: string };
type Layout = 'grid' | 'list' | 'table';
type Density = 'small' | 'medium' | 'large';

/** A navigable status strip; shadcn has no link-based shelf navigation. */
export function ShelfTabs({
  tabs,
  value,
  onValueChange,
}: {
  tabs: (Option & { href: string; count: number; shown?: number })[];
  value: string;
  onValueChange: (value: string) => void;
}) {
  const active = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [value]);
  return (
    <nav className="flex min-w-0 gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => (
        <a
          key={tab.value}
          ref={tab.value === value ? active : undefined}
          href={tab.href}
          aria-current={tab.value === value ? 'page' : undefined}
          onClick={(event) => {
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey ||
              event.defaultPrevented
            )
              return;
            const nativeEvent = event.nativeEvent;
            const nextValue = tab.value;
            queueMicrotask(() => {
              if (!nativeEvent.defaultPrevented) onValueChange(nextValue);
            });
          }}
          className="ui-control inline-flex shrink-0 items-center border-b-2 border-transparent px-2.5 py-1.5 text-sm text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
        >
          {tab.label}{' '}
          <span className="ml-1 tabular-nums">
            {tab.shown === undefined ? tab.count : `${tab.shown} / ${tab.count}`}
          </span>
        </a>
      ))}
    </nav>
  );
}

/** A single-select shelf type row, composed from the shadcn toggle group. */
export function ShelfTypeChips({
  label,
  options,
  value,
  onValueChange,
}: {
  label: string;
  options: Option[];
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(values) => {
        if (values[0]) onValueChange(values[0]);
      }}
      variant="outline"
      className="max-w-full items-stretch overflow-x-auto p-1"
    >
      {options.map((option) => (
        <ToggleGroupItem key={option.value} value={option.value} className={choiceToggleClass}>
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

type Labels = {
  sort: string;
  direction: string;
  ascending: string;
  descending: string;
  filter: string;
  clearFilters: string;
  removeFilter: string;
  layout: string;
  grid: string;
  list: string;
  table: string;
  controls: string;
  density: string;
  small: string;
  medium: string;
  large: string;
  select: string;
  view: string;
  items: string;
};
type Props = {
  labels: Labels;
  sorts: (Option & { defaultDirection: 'asc' | 'desc' })[];
  sort: string;
  direction: 'asc' | 'desc';
  onSortChange: (sort: string, direction: 'asc' | 'desc') => void;
  filters: ReactNode;
  active: { key: string; label: string }[];
  onRemoveFilter: (key: string) => void;
  onClearFilters: () => void;
  layout: Layout;
  onLayoutChange: (layout: Layout) => void;
  density: Density;
  onDensityChange: (density: Density) => void;
  columns?: ReactNode;
  onSelect: () => void;
  count: number;
};

function ShelfSetting<T extends Layout | Density>({
  label,
  options,
  value,
  onValueChange,
  labels,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onValueChange: (value: T) => void;
  labels: Labels;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <span className="text-sm font-medium wrap-anywhere">{label}</span>
      <ToggleGroup
        aria-label={label}
        value={[value]}
        onValueChange={([next]) => {
          const selected = options.find((option) => option === next);
          if (selected) onValueChange(selected);
        }}
        variant="outline"
        spacing={0}
        className={choiceGroupClass}
      >
        {options.map((option) => (
          <ToggleGroupItem key={option} value={option} className={choiceItemClass}>
            {labels[option]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/** Apply an order immediately. Keep presentation choices and removable filters independent. */
export function ShelfToolbar(p: Props) {
  const { labels: l } = p;
  const ViewIcon = { grid: LayoutGridIcon, list: ListIcon, table: TableIcon }[p.layout];
  const active = p.active.length > 0;
  return (
    <div className="min-w-0 space-y-1">
      <ListToolbar
        label={l.controls}
        scopeClassName="@max-[23rem]/toolbar:w-full"
        scope={
          <span className="text-sm text-muted-foreground tabular-nums">
            {p.count} {l.items}
          </span>
        }
        filters={
          <Menu
            title={l.filter}
            trigger={<ToolbarButton icon={<ListFilterIcon />} label={l.filter} compact disclosure />}
            content={<div className="grid min-w-0 gap-3">{p.filters}</div>}
          />
        }
        sort={
          <SortMenu
            label={l.sort}
            value={p.sort}
            options={p.sorts}
            onValueChange={(value) => {
              const selected = p.sorts.find((option) => option.value === value);
              if (selected) p.onSortChange(value, selected.defaultDirection);
            }}
            direction={{
              label: l.direction,
              value: p.direction,
              ascending: l.ascending,
              descending: l.descending,
              onValueChange: (direction) => p.onSortChange(p.sort, direction),
            }}
          />
        }
        view={
          <Menu
            title={l.view}
            trigger={
              <ToolbarButton
                icon={<ViewIcon />}
                label={l.view}
                aria-label={`${l.view} ${l[p.layout]}`}
                compact
                disclosure
              />
            }
            content={
              <div className="grid min-w-0 gap-4">
                <ShelfSetting
                  labels={l}
                  label={l.layout}
                  options={['grid', 'list', 'table']}
                  value={p.layout}
                  onValueChange={p.onLayoutChange}
                />
                <ShelfSetting
                  labels={l}
                  label={l.density}
                  options={['small', 'medium', 'large']}
                  value={p.density}
                  onValueChange={p.onDensityChange}
                />
                {p.layout === 'table' && p.columns}
              </div>
            }
          />
        }
        actions={<ToolbarButton icon={<ListChecksIcon />} label={l.select} compact onClick={p.onSelect} />}
      />
      {active && (
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {p.active.map((filter) => (
            <Button
              type="button"
              key={filter.key}
              variant="secondary"
              size="sm"
              aria-label={`${l.removeFilter}: ${filter.label}`}
              className="ui-control-sm text-start"
              onClick={() => p.onRemoveFilter(filter.key)}
            >
              {filter.label} <XIcon aria-hidden="true" />
            </Button>
          ))}
          {p.active.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm text-start"
              onClick={p.onClearFilters}
            >
              {l.clearFilters}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

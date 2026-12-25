import { DropdownMenuGroup, DropdownMenuLabel } from '@rezics/ui/shadcn/dropdown-menu';
import { SortOption, SortSelector } from '@rezics/ui/sort-selector';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';

export type PageOrder = 'best' | 'new' | 'oldest';

export function PageSort<T extends PageOrder | 'title' | 'default'>({
  order,
  orders,
  onChange,
  scope,
  compact = false,
  locale = getLocale(),
}: {
  order: T;
  orders: readonly T[];
  onChange: (order: T) => void;
  scope?: string;
  compact?: boolean;
  locale?: Locale;
}) {
  const options = { locale };
  const labels = {
    default: m.sort_default({}, options),
    best: m.sort_best({}, options),
    title: m.rw_collections_title({}, options),
    new: m.collection_discovery_order_recent({}, options),
    oldest: m.board_sort_oldest({}, options),
  };
  const label = scope ?? m.sort_page({}, options);
  return (
    <div data-slot="page-sort" className="inline-flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
      <span aria-hidden className={compact ? 'hidden sm:inline' : undefined}>
        {label}
      </span>
      <SortSelector label={label} current={labels[order]}>
        <DropdownMenuGroup>
          {compact && <DropdownMenuLabel className="sm:hidden">{label}</DropdownMenuLabel>}
          {orders.map((value) => (
            <SortOption key={value} selected={value === order} onSelect={() => onChange(value)}>
              {labels[value]}
            </SortOption>
          ))}
        </DropdownMenuGroup>
      </SortSelector>
    </div>
  );
}

/** Keep undated rows last in either direction and preserve native order for ties. */
export function compareDates(a: string | null, b: string | null, order: 'new' | 'oldest') {
  const left = a ? Date.parse(a) : NaN;
  const right = b ? Date.parse(b) : NaN;
  if (isNaN(left) || isNaN(right)) return Number(isNaN(left)) - Number(isNaN(right));
  return order === 'new' ? right - left : left - right;
}

import { SortMenu } from '@rezics/ui/sort-selector';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';

export type PageOrder = 'best' | 'new' | 'oldest';

export function PageSort<T extends PageOrder | 'title' | 'default'>({
  order,
  orders,
  onChange,
  onOpen,
  scope,
  compact = false,
  locale = getLocale(),
}: {
  order: T;
  orders: readonly T[];
  onChange: (order: T) => void;
  onOpen?: (() => void) | undefined;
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
  // A date is a separate field only when readers can also choose a different field.
  // Standalone reply orders remain the short Best, Newest and Oldest list.
  const newest = orders.find((value) => value === 'new');
  const oldest = orders.find((value) => value === 'oldest');
  const date = newest && oldest && orders.some((value) => value === 'title') ? { newest, oldest } : null;
  const byDate = date && (order === date.newest || order === date.oldest) ? date : null;
  const fields = orders
    .filter((value) => value !== date?.oldest)
    .map((value) => ({
      value,
      label: value === date?.newest ? m.correction_date({}, options) : labels[value],
    }));
  return (
    <div data-slot="page-sort" className="inline-flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
      <span aria-hidden className={compact ? 'hidden sm:inline' : undefined}>
        {label}
      </span>
      <SortMenu
        label={label}
        value={byDate?.newest ?? order}
        options={fields}
        onValueChange={onChange}
        onOpen={onOpen}
        direction={
          byDate
            ? {
                label: m.library_sort_direction({}, options),
                value: order === byDate.newest ? 'desc' : 'asc',
                ascending: labels.oldest,
                descending: labels.new,
                onValueChange: (direction) => onChange(direction === 'asc' ? byDate.oldest : byDate.newest),
              }
            : undefined
        }
      />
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

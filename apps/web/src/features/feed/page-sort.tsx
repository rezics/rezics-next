import { SortMenu } from '@rezics/ui/sort-selector';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';

export type PageOrder = 'best' | 'new' | 'oldest';

export type FeedOrder = 'default' | 'new' | 'oldest' | 'title';

function orderLabels(locale: Locale) {
  const options = { locale };
  return {
    best: m.sort_best({}, options),
    title: m.rw_collections_title({}, options),
    new: m.collection_discovery_order_recent({}, options),
    oldest: m.board_sort_oldest({}, options),
  };
}

/** Native activity is chronological. A manual date choice is distinct only when native order is ranked. */
export function feedSort(
  order: FeedOrder,
  onValueChange: (order: FeedOrder) => void,
  chronological: boolean,
  dated = true,
  locale = getLocale(),
) {
  const labels = orderLabels(locale);
  const options: { value: FeedOrder; label: string }[] = [
    { value: 'default', label: chronological ? labels.new : m.feeds_sort_best({}, { locale }) },
  ];
  if (dated && !chronological) options.push({ value: 'new', label: labels.new });
  if (dated) options.push({ value: 'oldest', label: labels.oldest });
  options.push({ value: 'title', label: labels.title });
  return {
    label: m.feeds_sort({}, { locale }),
    value: chronological && order === 'new' ? ('default' as const) : order,
    options,
    onValueChange,
  };
}

export function PageSort<T extends PageOrder>({
  order,
  orders,
  onChange,
  onOpen,
  scope,
}: {
  order: T;
  orders: readonly T[];
  onChange: (order: T) => void;
  onOpen?: (() => void) | undefined;
  scope?: string;
}) {
  const labels = orderLabels(getLocale());
  return (
    <SortMenu
      label={scope ?? m.feeds_sort()}
      value={order}
      options={orders.map((value) => ({ value, label: labels[value] }))}
      onValueChange={onChange}
      onOpen={onOpen}
    />
  );
}

/** Keep undated rows last in either direction and preserve native order for ties. */
export function compareDates(a: string | null, b: string | null, order: 'new' | 'oldest') {
  const left = a ? Date.parse(a) : NaN;
  const right = b ? Date.parse(b) : NaN;
  if (isNaN(left) || isNaN(right)) return Number(isNaN(left)) - Number(isNaN(right));
  return order === 'new' ? right - left : left - right;
}

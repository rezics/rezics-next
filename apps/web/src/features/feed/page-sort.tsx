import { SortOption, SortSelector } from '@rezics/ui/sort-selector';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';

export type PageOrder = 'best' | 'new' | 'oldest';

export function PageSort<T extends PageOrder | 'title'>({
  order,
  orders,
  onChange,
  locale = getLocale(),
}: {
  order: T;
  orders: readonly T[];
  onChange: (order: T) => void;
  locale?: Locale;
}) {
  const options = { locale };
  const labels = {
    best: m.sort_best({}, options),
    title: m.rw_collections_title({}, options),
    new: m.board_sort_new({}, options),
    oldest: m.board_sort_oldest({}, options),
  };
  return (
    <SortSelector label={m.sort_page({}, options)} current={labels[order]}>
      {orders.map((value) => (
        <SortOption key={value} selected={value === order} onSelect={() => onChange(value)}>
          {labels[value]}
        </SortOption>
      ))}
    </SortSelector>
  );
}

/** Keep undated rows last in either direction and preserve native order for ties. */
export function compareDates(a: string | null, b: string | null, order: 'new' | 'oldest') {
  const left = a ? Date.parse(a) : NaN;
  const right = b ? Date.parse(b) : NaN;
  if (isNaN(left) || isNaN(right)) return Number(isNaN(left)) - Number(isNaN(right));
  return order === 'new' ? right - left : left - right;
}

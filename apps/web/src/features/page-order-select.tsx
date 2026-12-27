import { SortMenu } from '@rezics/ui/sort-selector';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import type { PageOrder } from './page-order';

/** This page keeps its supplied order or sorts the disclosed names and titles. */
export function PageOrderSelect({
  value,
  onChange,
  locale = getLocale(),
  originalLabel,
  fieldLabel,
  reversible = true,
}: {
  value: PageOrder;
  onChange: (next: PageOrder) => void;
  locale?: Locale;
  originalLabel?: string;
  fieldLabel?: string;
  reversible?: boolean;
}) {
  const options = { locale };
  return (
    <div className="ms-auto flex min-w-0 max-w-full">
      <SortMenu<'original' | 'title'>
        label={m.rw_collections_page_order({}, options)}
        options={[
          { value: 'original', label: originalLabel ?? m.rw_collections_original({}, options) },
          {
            value: 'title',
            label:
              fieldLabel ?? (reversible ? m.library_column_title({}, options) : m.rw_collections_title({}, options)),
          },
        ]}
        value={value === 'original' ? 'original' : 'title'}
        onValueChange={onChange}
        direction={
          reversible && value !== 'original'
            ? {
                label: m.library_sort_direction({}, options),
                value: value === 'title-desc' ? 'desc' : 'asc',
                ascending: m.sort_ascending({}, options),
                descending: m.sort_descending({}, options),
                onValueChange: (direction) => onChange(direction === 'asc' ? 'title' : 'title-desc'),
              }
            : undefined
        }
      />
    </div>
  );
}

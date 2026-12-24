import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';

// Only the admitted visit can restore a discussion phrase. No query enters a shared address.
export function useTagFilter<T>(
  rows: readonly T[],
  title: (row: T) => string,
  label: string,
  locale: string,
  input: { onEdit: () => void } | { query: string; change: (query: string) => void },
) {
  const [local, setQuery] = useState('');
  const directory = 'onEdit' in input;
  const query = directory ? local : input.query;
  const fold = (value: string) => value.normalize('NFKC').toLocaleLowerCase(locale);
  const needle = fold(query.trim());
  const visible = directory || rows.length > 1 || !!query;
  const matches = visible && needle ? rows.filter((row) => fold(title(row)).includes(needle)) : rows;
  const numbers = new Intl.NumberFormat(locale);
  const empty = directory ? m.rwtagfind_local() : m.rw_access_no_matches();
  const control = visible ? (
    <div className={directory ? 'min-w-0 flex-1 basis-56 space-y-1' : 'space-y-1'}>
      <Input
        type="search"
        autoComplete="off"
        value={query}
        onChange={(event) => {
          if (directory) {
            input.onEdit();
            setQuery(event.currentTarget.value);
          } else input.change(event.currentTarget.value);
        }}
        aria-label={label}
        placeholder={label}
        className={directory ? 'scroll-my-28' : 'max-w-md'}
      />
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {needle && rows.length > 0
          ? matches.length
            ? m.realm_tags_filtered({ shown: numbers.format(matches.length), total: numbers.format(rows.length) })
            : empty
          : null}
      </p>
    </div>
  ) : null;
  return { matches, control, query };
}

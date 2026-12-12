import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';

// Keep text local to the mounted, admitted window. No query becomes part of a shared address.
export function useTagFilter<T>(
  rows: readonly T[],
  title: (row: T) => string,
  label: string,
  locale: string,
  directory?: { onEdit: () => void },
) {
  const [query, setQuery] = useState('');
  const fold = (value: string) => value.normalize('NFKC').toLocaleLowerCase(locale);
  const needle = fold(query.trim());
  const visible = !!directory || rows.length > 1;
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
          directory?.onEdit();
          setQuery(event.currentTarget.value);
        }}
        aria-label={label}
        placeholder={label}
        className={directory ? 'min-h-11 scroll-my-28' : 'min-h-11 max-w-md'}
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

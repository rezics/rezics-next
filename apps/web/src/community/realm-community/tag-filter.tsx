import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';

// Keep text local to the mounted, admitted window. No query becomes part of a shared address.
export function useTagFilter<T>(rows: readonly T[], title: (row: T) => string, label: string, locale: string) {
  const [query, setQuery] = useState('');
  const fold = (value: string) => value.normalize('NFKC').toLocaleLowerCase(locale);
  const needle = fold(query.trim());
  const matches = rows.length > 1 && needle ? rows.filter((row) => fold(title(row)).includes(needle)) : rows;
  const numbers = new Intl.NumberFormat(locale);
  const control = rows.length > 1 ? (
    <div className="space-y-1">
      <Input
        type="search"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        aria-label={label}
        placeholder={label}
        className="min-h-11 max-w-md"
      />
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {needle
          ? matches.length
            ? m.realm_tags_filtered({ shown: numbers.format(matches.length), total: numbers.format(rows.length) })
            : m.rw_access_no_matches()
          : null}
      </p>
    </div>
  ) : null;
  return { matches, control };
}

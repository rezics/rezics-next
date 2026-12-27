import { Input } from '@rezics/ui/shadcn/input';
import { useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { usePageFind } from '../../search/header-search/page-find';

// The directory and the selected discussion list share one shell field. A phrase never enters the URL.
export function useSubjectFilter<T>(
  rows: readonly T[],
  title: (row: T) => string,
  locale: string,
  input: {
    directory?: boolean;
    label?: string;
    active: boolean;
    query: string;
    change: (query: string) => void;
    current: () => boolean;
  },
) {
  const { active, current, change, directory } = input;
  const query = active ? input.query : '';
  const label = input.label ?? (directory ? m.realm_linked_filter_names() : m.realm_linked_filter_titles());
  const summary = useRef<HTMLParagraphElement>(null);
  const header = usePageFind({
    label,
    query,
    isCurrent: current,
    enabled: active,
    maxLength: 512,
    onSubmit(text) {
      change(text);
      if (text) summary.current?.focus();
    },
  });
  const fold = (value: string) => value.normalize('NFKC').toLocaleLowerCase(locale);
  const needle = fold(query.trim());
  const matches = needle ? rows.filter((row) => fold(title(row)).includes(needle)) : rows;
  const numbers = new Intl.NumberFormat(locale);
  const control = active ? (
    <>
      {!header ? (
        <Input
          type="search"
          autoComplete="off"
          maxLength={512}
          value={query}
          onChange={(event) => {
            if (current()) change(event.currentTarget.value);
          }}
          aria-label={label}
          placeholder={label}
          className="max-w-md scroll-my-28"
        />
      ) : null}
      <p
        ref={summary}
        tabIndex={-1}
        role="status"
        className="min-w-0 scroll-my-28 rounded-sm text-sm wrap-anywhere empty:sr-only focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        {needle ? (
          <>
            <bdi className="font-medium">{query}</bdi>
            {' · '}
            {matches.length ? (
              m.realm_linked_filtered({ shown: numbers.format(matches.length), total: numbers.format(rows.length) })
            ) : (
              <span>{directory ? m.realm_linked_lookup_local() : m.rw_access_no_matches()}</span>
            )}
          </>
        ) : null}
      </p>
    </>
  ) : null;
  return { matches, control, query };
}

import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter, useRouterState, type AnyRouter } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { usePageFind } from '../search/header-search/page-find';
import { browserSessionOwner } from '../session/browser-state';
import { directoryCopy } from './copy';

const limit = 80;
const empty = { query: '', source: '' };
type Selection = typeof empty & { key: string; revision: number; locale: Locale };

// Only the most recent directory entry in this tab can recover its filters on Back.
const visits = new WeakMap<AnyRouter, Selection>();

export function useDirectoryFilters(locale: Locale) {
  const router = useRouter();
  const key = useRouterState({ select: (s) => s.location.state.__TSR_key });
  const { revision } = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const [saved, setSaved] = useState(() => visits.get(router));
  const current = key && saved?.key === key && saved.locale === locale && saved.revision === revision ? saved : empty;
  function change(filters: typeof empty) {
    if (
      !key ||
      browserSessionOwner.getSnapshot().revision !== revision ||
      router.state.location.state.__TSR_key !== key
    )
      return;
    const value = { ...filters, key, revision, locale };
    visits.set(router, value);
    setSaved(value);
  }
  return {
    query: current.query,
    source: current.source,
    find: (query: string) => change({ query: query.trim().slice(0, limit), source: '' }),
    filterImports: (source: string) => change({ query: '', source: source.slice(0, limit) }),
  };
}

function words(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .split(/[\s.,·/_-]+/u)
    .filter(Boolean);
}

export function directoryMatcher(query: string) {
  const tokens = words(query);
  return (...fields: (string | undefined)[]) => {
    if (!query) return true;
    const text = words(fields.join(' ')).join(' ');
    return tokens.length > 0 && tokens.every((word) => text.includes(word));
  };
}

export function DirectoryFind({
  locale,
  query,
  find,
  found,
  showAll,
}: {
  locale: Locale;
  query: string;
  find: (query: string) => void;
  found: boolean;
  showAll: () => void;
}) {
  const copy = directoryCopy[locale];
  const inHeader = usePageFind({ label: copy.find, query, maxLength: limit, onSubmit: find });
  return (
    <>
      {!inHeader && (
        <form
          className="flex items-center gap-2 [@media(scripting:none)]:hidden"
          role="search"
          aria-label={copy.find}
          onSubmit={(event) => {
            event.preventDefault();
            find(String(new FormData(event.currentTarget).get('filter') ?? ''));
          }}
        >
          <Input
            key={query}
            name="filter"
            type="search"
            aria-label={copy.find}
            placeholder={copy.find}
            defaultValue={query}
            maxLength={limit}
            autoComplete="off"
          />
          <Button type="submit" size="icon" variant="outline" aria-label={copy.find}>
            <ArrowRight aria-hidden />
          </Button>
        </form>
      )}
      {query && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t pt-4">
          <div className="min-w-0 text-sm" role="status">
            {found && <>{m.search_results({}, { locale })} · </>}
            <bdi className="font-semibold">{query}</bdi>
            {!found && <span className="mt-1 block text-muted-foreground">{copy.noMatch}</span>}
          </div>
          <Button type="button" className="ui-control" variant="outline" onClick={showAll}>
            {copy.showAll}
          </Button>
        </div>
      )}
    </>
  );
}

import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter, useRouterState, type AnyRouter } from '@tanstack/react-router';
import { ArrowRight, Pin } from 'lucide-react';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { usePageFind } from '../search/header-search/page-find';
import { productIds, productName, type ProductId } from '../shell/product-navigation';
import { browserSessionOwner } from '../session/browser-state';
import { directoryCopy } from './copy';
import { shortcutCopy } from './shortcut-copy';
import { actionTerms, storyTerms } from './story-terms';

export function startAddress(path: `/${string}`, search?: Record<string, string>) {
  return search ? path + '?' + new URLSearchParams(search) : path;
}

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
    const parts = words(fields.join(' '));
    const text = parts.join(' ');
    return (
      tokens.length > 0 &&
      tokens.every((word) => {
        // JSON Lines has a different format. A Review log is unrelated to Dialogue.
        if (word === 'json') return parts.includes(word);
        if (word === 'log') return parts.some((part) => part.startsWith(word));
        return text.includes(word);
      })
    );
  };
}

// People often remember a destination heading better than the product name.
type Destination = string | { label: string; terms: string };

function actionWords(entry: Destination) {
  return typeof entry === 'string' ? entry : entry.label + ' ' + entry.terms;
}

function destinationNames(locale: Locale): Record<ProductId, Destination[]> {
  const o = { locale };
  return {
    notes: [m.knowledge_memo_new({}, o), m.knowledge_memo_recent({}, o)],
    studio: [m.studio_books_heading({}, o)],
    dialogue: [
      m.conversation_title({}, o),
      m.conversation_create({}, o),
      m.conversation_compare({}, o),
      m.conversation_txt_review({}, o),
    ],
    research: [m.research_compare({}, o), m.research_claim({}, o)],
    compare: [m.subject_compare_title({}, o)],
    cite: [{ label: m.cite_bibliography({}, o), terms: actionTerms(locale, 'bibliography') }, m.cite_add({}, o)],
    lists: [
      m.library_collections({}, o),
      m.collection_discovery_heading({}, o),
      { label: m.collection_lists_agenda_title({}, o), terms: storyTerms[locale].club },
    ],
    rank: [
      m.rank_new({}, o),
      m.rank_saved_boards({}, o),
      { label: m.board_layout_tiers({}, o), terms: actionTerms(locale, 'tiers') },
      m.rank_circle_action({}, o),
    ],
    worlds: [m.atlas_entry_public({}, o), m.atlas_entry_mine({}, o)],
  };
}

export function matchingProducts(locale: Locale, matches: ReturnType<typeof directoryMatcher>, filtered: boolean) {
  if (!filtered) return productIds.map((product) => ({ product, heading: undefined }));
  const local = destinationNames(locale);
  const english = locale === 'en' ? local : destinationNames('en');
  return productIds.flatMap((product) => {
    const name = productName(product, locale);
    const card = [
      name,
      directoryCopy[locale].tasks[product],
      productName(product, 'en'),
      directoryCopy.en.tasks[product],
    ];
    if (matches(...card)) return [{ product, heading: undefined }];
    // A single action must explain the match. "New" and "Saved" can name different commands.
    const action = local[product].find((entry, i) =>
      matches(...card, actionWords(entry), actionWords(english[product][i]!)),
    );
    if (!action) return [];
    const heading = typeof action === 'string' ? action : action.label;
    return [{ product, heading: heading === name ? undefined : heading }];
  });
}

export function Pinned({ locale }: { locale: Locale }) {
  const label = shortcutCopy[locale].pinned;
  return (
    <span className="ms-1.5 inline-flex items-center gap-1 align-middle text-xs font-normal text-muted-foreground">
      <Pin aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}

export function DirectoryFind({
  locale,
  query,
  find,
  found,
  showAll,
  shortcuts,
}: {
  locale: Locale;
  query: string;
  find: (query: string) => void;
  found: boolean;
  showAll: () => void;
  shortcuts?: ReactNode;
}) {
  const copy = directoryCopy[locale];
  const inHeader = usePageFind({
    label: copy.find,
    compactPlaceholder: copy.findTool,
    query,
    maxLength: limit,
    onSubmit: find,
  });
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
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {shortcuts}
            <Button type="button" className="ui-control" variant="outline" onClick={showAll}>
              {copy.showAll}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

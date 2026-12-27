import type { ChapterQuery, ChapterSearchPage, ChapterPreparing } from '@rezics/client/chapter-discovery';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { csrfHeaders } from '../../session/browser-state';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { placementOrdinals } from './catalogue-chapters';
import {
  ChapterContentsList,
  ChapterContentsRow,
  chapterRowLink,
  MissingChapterEntry,
  PlacementLabel,
} from './chapter-contents-list';
import {
  chapterQuery,
  facets,
  filteredBy,
  forgetChapterSearch,
  noFilters,
  rememberChapterSearch,
  resultLink,
  searchOccurrence,
  type ChapterBook,
  type ChapterFacet,
  type ChapterFilters,
  type DiscoveryVisit,
} from './chapter-discovery';
import { contentsPreviewSize } from './contents-disclosure';
import { readChapterMatches, readChapterFacets } from './subject-contents-read';

export type ChapterSearchEntry = {
  book: ChapterBook;
  viewer: string | null;
  generation: number;
  source: ChapterQuery['scope'];
  start?: ChapterFilters | undefined;
  visit?: DiscoveryVisit | undefined;
  publicationCursor?: string | null | undefined;
};
type Choice = ChapterSearchPage['labels'][number];
type Window<T> = { items: T[]; next: string | null; labels?: Choice[] };
const facetName = {
  'rezics:chapterKind': m.book_chapter_search_kind,
  'schema:character': m.subject_characters,
  'schema:keywords': m.subject_tags,
};
const pill = 'ui-touch-target h-auto min-w-0 max-w-full gap-1.5 py-1.5 whitespace-normal wrap-anywhere';

/** Follow at most two preparation continuations automatically. Ordinary pages always wait for the reader. */
function useWindows<T>(
  key: unknown[],
  read: (cursor: string | null, signal: AbortSignal) => Promise<Window<T> | ChapterPreparing | null>,
  initial: string | null = null,
  enabled = true,
) {
  const query = useInfiniteQuery({
    enabled,
    queryKey: ['book-chapter-search', ...key, initial],
    initialPageParam: initial,
    queryFn: async ({ pageParam, signal }) => {
      const page = await read(pageParam, signal);
      if (!page || (page.next && page.next === pageParam)) throw new Error('Chapter search unavailable');
      return { ...page, cursor: pageParam };
    },
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    getNextPageParam: ({ next }, _, __, seen) => (next && !seen.includes(next) ? next : undefined),
  });
  const pages = query.isError ? [] : (query.data?.pages ?? []);
  const last = pages.at(-1);
  const rows = pages.flatMap((page) =>
    'preparing' in page ? [] : page.items.map((item) => ({ item, cursor: page.cursor })),
  );
  const labels = pages.flatMap((page) => ('preparing' in page ? [] : (page.labels ?? [])));
  const preparing = !!last && 'preparing' in last;
  const advance = preparing && query.hasNextPage && pages.length <= 2;
  const { fetchNextPage, isFetching } = query;
  useEffect(() => {
    if (!advance || isFetching) return;
    const timer = setTimeout(() => void fetchNextPage({ cancelRefetch: false }), 150);
    return () => clearTimeout(timer);
  }, [advance, isFetching, fetchNextPage, last]);
  const busy = isFetching || advance;
  const failed = query.isError || (!!last?.next && !query.hasNextPage);
  const more = query.hasNextPage && !busy;
  const controls = (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground empty:hidden">
      {failed ? (
        <>
          <span role="status">{m.subject_section_failed()}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={pill}
            onClick={() => void (more ? query.fetchNextPage() : query.refetch())}
          >
            {m.subject_section_retry()}
          </Button>
        </>
      ) : busy ? (
        <span role="status">{m.discovery_loading()}</span>
      ) : more ? (
        <>
          {preparing && <span role="status">{m.book_chapter_search_preparing()}</span>}
          <Button type="button" size="sm" variant="ghost" className={pill} onClick={() => void query.fetchNextPage()}>
            <ChevronDown aria-hidden />
            {preparing ? m.book_chapter_search_continue() : m.disclosure_show_more()}
          </Button>
        </>
      ) : null}
    </div>
  );
  return { rows, labels, controls, busy, failed, preparing, more, empty: !busy && !failed && !more && !rows.length };
}

function FacetOptions({
  entry,
  field,
  input,
  update,
}: {
  entry: ChapterSearchEntry;
  field: ChapterFacet;
  input: ChapterFilters;
  update: (value: ChapterFilters) => void;
}) {
  const { book, source, viewer } = entry;
  const locale = book.locale as Locale;
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timeout = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timeout);
  }, [text]);
  const base = chapterQuery(book, source, input, field);
  const page = useWindows<Choice>(
    ['facets', book.id, viewer, entry.generation, base, field, search],
    async (cursor, signal) => {
      const query = {
        ...base,
        facets: [{ property: field, size: 10, ...(search && { text: search }), ...(cursor && { cursor }) }],
      };
      const result = await readChapterFacets({
        headers: csrfHeaders(),
        data: { query, id: book.id, locale, viewer },
        signal,
      });
      if (!result || 'preparing' in result) return result;
      return result.facets.find((facet) => facet.property === field) ?? null;
    },
  );
  const chosen = input[field];
  const all = field === 'schema:keywords' ? 'allTags' : 'allCharacters';
  const limit = field === 'schema:keywords' ? 8 : 12;
  return (
    <section aria-label={facetName[field]()} className="space-y-2 border-t pt-3 [&_div:empty]:hidden">
      <div className="flex flex-wrap items-center gap-3">
        {field !== 'rezics:chapterKind' && (
          <Input
            type="search"
            className="ui-touch-target max-w-xs"
            aria-label={m.classification_search()}
            placeholder={m.classification_search()}
            maxLength={128}
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
        {field !== 'rezics:chapterKind' && chosen.length > 1 && (
          <label className="ui-touch-target inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={input[all]}
              onChange={(event) => update({ ...input, [all]: event.target.checked })}
            />
            {m.book_chapter_search_all()}
          </label>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap gap-2" aria-busy={page.busy}>
        {page.rows.map(({ item }) => {
          const active = chosen.includes(item.id);
          return (
            <Button
              type="button"
              key={item.id}
              variant={active ? 'default' : 'outline'}
              size="sm"
              className={pill}
              aria-pressed={active}
              disabled={!active && chosen.length >= limit}
              onClick={() => {
                update({ ...input, [field]: active ? chosen.filter((id) => id !== item.id) : [...chosen, item.id] });
              }}
            >
              {active && <Check aria-hidden />}
              <bdi lang={item.label.language}>{item.label.value}</bdi>
            </Button>
          );
        })}
        {page.empty && (
          <span role="status" className="text-sm text-muted-foreground">
            {m.book_chapter_search_empty_values()}
          </span>
        )}
        {page.controls}
      </div>
    </section>
  );
}

/** Catalogue comparison and filtered search share disclosure, preparation and pagination. */
export function useChapterMatches(
  entry:
    | {
        book: ChapterBook;
        viewer: string | null;
        generation: number | string;
        source: ChapterQuery['scope'];
        publicCatalogue?: boolean;
      }
    | undefined,
  selection: ChapterFilters = noFilters,
  initial?: string | null,
) {
  const query = entry && { ...chapterQuery(entry.book, entry.source, selection), limit: contentsPreviewSize };
  return useWindows<ChapterSearchPage['items'][number]>(
    ['results', entry?.book.id, entry?.viewer, entry?.generation, query, !!entry?.publicCatalogue],
    async (cursor, signal) => {
      if (!entry || !query) return null;
      const { book, viewer } = entry;
      return readChapterMatches({
        headers: csrfHeaders(),
        data: {
          id: book.id,
          locale: book.locale as Locale,
          viewer,
          ...(entry.publicCatalogue && { publicCatalogue: true as const }),
          query: { ...query, ...(cursor && { cursor }) },
        },
        signal,
      });
    },
    initial,
    !!entry,
  );
}

function SearchResults({
  entry,
  selection,
  visit,
  renderChips,
  restart,
}: {
  entry: ChapterSearchEntry;
  selection: ChapterFilters;
  visit: DiscoveryVisit | undefined;
  renderChips: (labels: Choice[]) => ReactNode;
  restart: () => void;
}) {
  const router = useRouter({ warn: false });
  const { book, viewer, source, publicationCursor = null } = entry;
  const locale = book.locale as Locale;
  const page = useChapterMatches(entry, selection, visit?.cursor);
  const [token] = useState(() => crypto.randomUUID());
  const selected = useRef<HTMLAnchorElement>(null);
  const restored = useRef(false);
  useEffect(() => {
    if (!visit || page.busy || restored.current || !selected.current || !selected.current.getClientRects().length)
      return;
    restored.current = true;
    // On Back the router can focus the containing main while the page is loading.
    // Leave a reader's own move to a different control alone.
    const active = document.activeElement;
    if (active && active !== document.body && active !== selected.current.closest('main')) return;
    selected.current.focus({ preventScroll: true });
    window.scrollBy(0, selected.current.getBoundingClientRect().top - visit.top);
    selected.current.scrollIntoView({ block: 'nearest' });
  }, [visit, page.busy]);
  const labels = new Map(page.labels.map(({ id, label }) => [id, label]));
  const ordinals = placementOrdinals(
    page.rows.map(({ item }) => ({
      statement: searchOccurrence(item),
      volume: item.volume?.statement,
      label: item.chapter.label.value,
      position: item.placement.position,
    })),
  );
  return (
    <div data-slot="chapter-search-results" className="min-w-0" aria-busy={page.busy}>
      {renderChips(page.labels)}
      {visit?.cursor && (
        <Button size="sm" variant="ghost" type="button" className={pill} onClick={restart}>
          {m.book_chapter_search_restart()}
        </Button>
      )}
      {!page.busy &&
        !page.failed &&
        !page.preparing &&
        visit &&
        !page.rows.some(({ item }) => searchOccurrence(item) === visit.row) && <MissingChapterEntry locale={locale} />}
      <ChapterContentsList>
        {page.rows.map(({ item, cursor }, index) => {
          const key = searchOccurrence(item);
          const href = resultLink(book, source, item, token, publicationCursor);
          const kind = item.matched.placementKind && labels.get(item.matched.placementKind);
          const volume = item.volume;
          const showVolume = volume && page.rows[index - 1]?.item.volume?.statement !== volume.statement;
          const chapter = item.chapter.label;
          const active = key === visit?.row;
          return (
            <ChapterContentsRow
              key={key}
              occurrenceId={key}
              chapter={
                <>
                  {showVolume && (
                    <h4 className="min-w-0 px-2 pt-3 text-sm font-semibold wrap-anywhere">
                      {volume.position && (
                        <bdi className="me-3 text-muted-foreground tabular-nums">{volume.position}</bdi>
                      )}
                      <bdi lang={volume.label.language}>{volume.label.value}</bdi>
                    </h4>
                  )}
                  {href ? (
                    <a
                      href={href}
                      ref={active ? selected : undefined}
                      aria-current={active ? 'location' : undefined}
                      onClick={(event) => {
                        if (event.button || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
                        rememberChapterSearch(book, viewer, {
                          history: router?.history.location.state.__TSR_key ?? null,
                          token,
                          source,
                          selection,
                          publicationCursor,
                          cursor,
                          row: key,
                          top: event.currentTarget.getBoundingClientRect().top,
                        });
                      }}
                      className={chapterRowLink}
                    >
                      <PlacementLabel
                        ordinal={ordinals.get(key)}
                        locale={locale}
                        row={{ label: chapter.value, lang: chapter.language, position: item.placement.position }}
                      />
                      {kind && (
                        <bdi
                          lang={kind.language}
                          className="ms-auto max-w-1/3 shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs wrap-anywhere"
                        >
                          {kind.value}
                        </bdi>
                      )}
                    </a>
                  ) : (
                    <p role="status">{m.book_reader_selection_unavailable()}</p>
                  )}
                </>
              }
            />
          );
        })}
      </ChapterContentsList>
      {page.empty && !visit && (
        <p role="status" className="px-2 py-5 text-sm text-muted-foreground">
          {selection['schema:character'].length ? m.book_chapter_search_empty_cast() : m.book_chapter_search_empty()}
        </p>
      )}
      <div className="flex justify-center py-1">{page.controls}</div>
    </div>
  );
}

export function ChapterSearch({
  entry,
  children,
  jump,
}: {
  entry?: ChapterSearchEntry | undefined;
  children: ReactNode;
  jump?: ReactNode;
}) {
  if (!entry)
    return (
      <>
        {jump}
        {children}
      </>
    );
  return (
    <SearchPanel entry={entry} jump={jump}>
      {children}
    </SearchPanel>
  );
}

function SearchPanel({ entry, children, jump }: { entry: ChapterSearchEntry; children: ReactNode; jump?: ReactNode }) {
  const [visit, setVisit] = useState(entry.visit);
  const [selection, setSelection] = useState(entry.visit?.selection ?? entry.start ?? noFilters);
  const [draft, setDraft] = useState(selection);
  const [field, setField] = useState<ChapterFacet>();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const active = filteredBy(selection);
  const [title, setTitle] = useState(selection.text);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setTitle(draft.text), 250);
    return () => clearTimeout(timer);
  }, [open, draft.text]);
  const close = () => {
    setOpen(false);
    setField(undefined);
    trigger.current?.focus();
  };
  const restart = () => {
    forgetChapterSearch(visit);
    setVisit(undefined);
  };
  const commit = (next: ChapterFilters) => {
    setSelection(next);
    restart();
    close();
  };
  const chip = (title: string, next: ChapterFilters, key: string) => (
    <Button
      key={key}
      type="button"
      size="sm"
      variant="secondary"
      className={pill}
      aria-label={m.book_chapter_search_remove({ name: title })}
      onClick={() => commit(next)}
    >
      <bdi>{title}</bdi>
      <X aria-hidden />
    </Button>
  );
  const chips = (labels: Choice[]) => (
    <div className="flex flex-wrap items-center gap-1.5 px-1 py-2">
      {selection.text && chip(selection.text, { ...selection, text: '' }, 'title')}
      {facets.map((key) => {
        const values = selection[key];
        if (!values.length) return null;
        const all =
          (key === 'schema:keywords' && selection.allTags) || (key === 'schema:character' && selection.allCharacters);
        return (
          <div
            role="group"
            aria-label={facetName[key]()}
            key={key}
            className="flex min-w-0 flex-wrap items-center gap-1.5"
          >
            {values.length > 1 && (
              <span className="text-xs font-medium text-muted-foreground">
                {all ? m.book_chapter_search_match_all() : m.book_chapter_search_match_any()}
              </span>
            )}
            {values.map((value) =>
              chip(
                labels.find(({ id }) => id === value)?.label.value || facetName[key](),
                { ...selection, [key]: values.filter((id) => id !== value) },
                value,
              ),
            )}
          </div>
        );
      })}
    </div>
  );
  return (
    <div className="@container min-w-0" data-slot="chapter-search">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
        {active ? (
          <Button type="button" variant="ghost" size="sm" className={pill} onClick={() => commit(noFilters)}>
            <ArrowLeft className="rtl:rotate-180" aria-hidden />
            {m.book_chapter_search_browse()}
          </Button>
        ) : (
          jump
        )}
        <Button
          type="button"
          ref={trigger}
          size="sm"
          variant={open ? 'secondary' : 'ghost'}
          className={pill + ' ms-auto min-h-11 min-w-11 px-3'}
          aria-label={m.book_chapter_search_open()}
          title={m.book_chapter_search_open()}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            if (open) return close();
            setDraft(selection);
            setTitle(selection.text);
            setOpen(true);
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          <Search aria-hidden />
          <span className={jump && !active ? 'hidden @[28rem]:inline' : undefined}>{m.book_chapter_search_open()}</span>
        </Button>
      </div>
      <div hidden={!open} id={id}>
        {open && (
          <form
            className="my-2 space-y-2 rounded-2xl bg-muted/60 p-3 sm:p-4"
            onSubmit={(event) => {
              event.preventDefault();
              commit({ ...draft, text: draft.text.trim() });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
            }}
          >
            <div className="flex max-w-2xl items-center gap-2">
              <Input
                ref={input}
                type="search"
                className="ui-touch-target min-w-0 bg-background"
                aria-label={m.book_chapter_search_title()}
                placeholder={m.book_chapter_search_title()}
                value={draft.text}
                maxLength={128}
                autoComplete="off"
                onChange={(event) => setDraft({ ...draft, text: event.target.value })}
              />
              <Button type="submit" size="sm" className={pill} disabled={!filteredBy(draft) && !active}>
                {m.search_submit()}
              </Button>
            </div>
            <div className="flex flex-wrap gap-0.5">
              {facets.map((key) => (
                <Button
                  type="button"
                  key={key}
                  size="sm"
                  variant="ghost"
                  className={
                    pill +
                    ' bg-transparent px-1.5 text-muted-foreground aria-expanded:bg-background aria-expanded:text-foreground'
                  }
                  aria-expanded={key === field}
                  onClick={() => setField(field === key ? undefined : key)}
                >
                  {facetName[key]()} {draft[key].length || null}
                  <ChevronDown aria-hidden />
                </Button>
              ))}
            </div>
            {field && (
              <FacetOptions
                key={field}
                entry={entry}
                field={field}
                input={{ ...draft, text: title }}
                update={(changed) => setDraft({ ...changed, text: draft.text })}
              />
            )}
            {entry.source.kind === 'hosted' && (
              <p className="text-sm text-muted-foreground">{m.book_chapter_search_hosted()}</p>
            )}
          </form>
        )}
      </div>
      {active && (
        <SearchResults
          key={JSON.stringify([selection, visit?.token])}
          entry={entry}
          selection={selection}
          visit={visit}
          renderChips={chips}
          restart={restart}
        />
      )}
      <div hidden={active}>{children}</div>
    </div>
  );
}

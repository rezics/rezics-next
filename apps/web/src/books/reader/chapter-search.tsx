import type { ChapterQuery, ChapterSearchPage } from '@rezics/client/chapter-discovery';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { pill, useWindows } from './chapter-windows';
import { ArrowLeft, Check, ChevronDown, Search, UsersRound, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { csrfHeaders } from '../../session/browser-state';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { placementOrdinals } from './catalogue-chapters';
import { characterTrailCopy } from './character-trail-copy';
import { StoppingPoint, TrailEvidence, useTrailPlan } from './character-trail';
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
  start?: (ChapterFilters & { beginRecap?: boolean }) | undefined;
  visit?: DiscoveryVisit | undefined;
  publicationCursor?: string | null | undefined;
};
type Choice = ChapterSearchPage['labels'][number];
const stopRow = 'checkpoint';
const facetName = {
  'rezics:chapterKind': m.book_chapter_search_kind,
  'schema:character': m.subject_characters,
  'schema:keywords': m.subject_tags,
};
function FacetOptions({
  entry,
  field,
  input,
  update,
  trail = false,
  named,
  names,
}: {
  entry: ChapterSearchEntry;
  field: ChapterFacet;
  input: ChapterFilters;
  update: (value: ChapterFilters) => void;
  trail?: boolean;
  named?: (choice: Choice) => void;
  names?: ReadonlyMap<string, string>;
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
  const limit = trail ? 2 : field === 'schema:keywords' ? 8 : 12;
  return (
    <section aria-label={facetName[field]()} className="space-y-2 border-t pt-3 [&_div:empty]:hidden">
      <div className="flex flex-wrap items-center gap-3">
        {field !== 'rezics:chapterKind' && (
          <Input
            autoFocus={trail}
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
        {!trail && field !== 'rezics:chapterKind' && chosen.length > 1 && (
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
        {trail &&
          !page.busy &&
          chosen.map((id, index) => {
            if (page.rows.some(({ item }) => item.id === id)) return null;
            const name = names?.get(id) || m.work_cast_character({}, { locale }) + ' ' + (index + 1);
            return (
              <Button
                key={id}
                type="button"
                size="sm"
                className={pill}
                aria-label={m.book_chapter_search_remove({ name })}
                onClick={() => update({ ...input, [field]: chosen.filter((other) => other !== id) })}
              >
                <bdi>{name}</bdi>
                <X aria-hidden />
              </Button>
            );
          })}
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
                if (!active) named?.(item);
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
  recap,
  chosenNames,
}: {
  entry: ChapterSearchEntry;
  selection: ChapterFilters;
  visit: DiscoveryVisit | undefined;
  renderChips: (labels: Choice[]) => ReactNode;
  restart: () => void;
  recap: (labels: Choice[], trigger: HTMLButtonElement) => void;
  chosenNames: Map<string, string>;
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
  const copy = characterTrailCopy[locale];
  const people = selection['schema:character'];
  const trail = people.length > 0 && (people.length === 1 || selection.allCharacters);
  const through = selection.through;
  const canPlan = trail && source.kind !== 'hosted';
  const ordinals = placementOrdinals(
    page.rows.map(({ item }) => ({
      statement: searchOccurrence(item),
      volume: item.volume?.statement,
      label: item.chapter.label.value,
      position: item.placement.position,
    })),
  );
  const plan = useTrailPlan(entry, canPlan ? page.rows : [], visit?.picks);
  const atStop = !!through && visit?.row === stopRow;
  const stopLink =
    through &&
    !page.failed &&
    !page.preparing &&
    !page.busy &&
    source.kind === 'catalogue' &&
    resultLink(
      book,
      source,
      {
        chapter: { id: through.subject, label: { value: m.book_reader_chapter({}, { locale }), language: locale } },
        placement: { holder: book.id, statement: through.statement, position: through.position },
      },
      token,
      publicationCursor,
    );
  const names = people.map((id) => chosenNames.get(id)).filter(Boolean);
  const remember = (top: number, row: string, cursor: string | null) =>
    rememberChapterSearch(book, viewer, {
      history: router?.history.location.state.__TSR_key ?? null,
      token,
      source,
      selection,
      publicationCursor,
      cursor,
      row,
      top,
      picks: plan.keys,
    });
  return (
    <div data-slot="chapter-search-results" className="min-w-0" aria-busy={page.busy}>
      {through ? (
        <div className="space-y-1 px-2 py-3">
          <h3 className="font-semibold">
            {names.length === people.length && (
              <>
                <bdi>{names.join(' · ')}</bdi>
                {' · '}
              </>
            )}
            {copy.through} <bdi>{through.position}</bdi>
            {selection.stopNumber &&
              ' · ' + m.literary_edition_chapters_entry({ number: selection.stopNumber }, { locale })}
          </h3>
          <p className="text-sm text-muted-foreground">{copy.places}</p>
        </div>
      ) : (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
          {renderChips(page.labels)}
          {trail &&
            !!page.rows.length &&
            source.kind === 'catalogue' &&
            !selection.text &&
            !selection['schema:keywords'].length &&
            !selection['rezics:chapterKind'].length && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={pill}
                aria-haspopup="dialog"
                onClick={(event) => recap(page.labels, event.currentTarget)}
              >
                {copy.recap}
              </Button>
            )}
        </div>
      )}
      {trail &&
        people.length === 2 &&
        page.rows.length > 0 &&
        page.rows.every(({ item }) => item.matched.characters.length === 2) && (
          <p className="px-2 py-2 text-sm text-muted-foreground">{copy.shared}</p>
        )}
      {visit?.cursor && (
        <Button size="sm" variant="ghost" type="button" className={pill} onClick={restart}>
          {m.book_chapter_search_restart()}
        </Button>
      )}
      {!page.busy &&
        !page.failed &&
        !page.preparing &&
        visit &&
        !atStop &&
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
                  <div className={trail ? 'grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center' : undefined}>
                    {canPlan && href ? plan.check(key) : trail ? <span /> : null}
                    {href ? (
                      <a
                        href={href}
                        ref={active ? selected : undefined}
                        aria-current={active ? 'location' : undefined}
                        onClick={(event) => {
                          if (event.button || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
                          remember(event.currentTarget.getBoundingClientRect().top, key, cursor);
                        }}
                        className={chapterRowLink}
                      >
                        <PlacementLabel
                          ordinal={ordinals.get(key)}
                          locale={locale}
                          row={
                            through
                              ? {
                                  label: m.atlas_reader_chapter({ chapter: item.placement.position! }, { locale }),
                                  lang: locale,
                                  position: undefined,
                                }
                              : { label: chapter.value, lang: chapter.language, position: item.placement.position }
                          }
                        />
                        {kind && (
                          <bdi
                            lang={kind.language}
                            className={
                              (trail ? 'hidden @[32rem]:inline ' : '') +
                              'ms-auto max-w-1/3 shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs wrap-anywhere'
                            }
                          >
                            {kind.value}
                          </bdi>
                        )}
                      </a>
                    ) : (
                      <p role="status">{m.book_reader_selection_unavailable()}</p>
                    )}
                    {trail && (
                      <TrailEvidence
                        book={book}
                        item={item}
                        kind={kind ? kind.value : undefined}
                        remember={(top) => remember(top, key, cursor)}
                        name={(id) =>
                          labels.get(id)?.value ||
                          chosenNames.get(id) ||
                          m.work_cast_character({}, { locale }) + ' ' + (people.indexOf(id) + 1)
                        }
                      />
                    )}
                  </div>
                </>
              }
            />
          );
        })}
      </ChapterContentsList>
      {page.empty && (!visit || atStop) && (
        <p role="status" className="px-2 py-5 text-sm text-muted-foreground">
          {selection['schema:character'].length ? m.book_chapter_search_empty_cast() : m.book_chapter_search_empty()}
          {trail && !through && source.kind !== 'hosted' && book.context === PAGE_GLOBAL_CONTEXT && !book.realm && (
            <span className="mt-2 block">{copy.repair}</span>
          )}
        </p>
      )}
      <div className="flex justify-center py-1">{page.controls}</div>
      {stopLink && (
        <a
          href={stopLink}
          className="ui-touch-target inline-flex items-center px-2 text-sm underline underline-offset-4"
          ref={atStop ? selected : undefined}
          onClick={(event) => {
            if (event.button || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
            remember(event.currentTarget.getBoundingClientRect().top, stopRow, null);
          }}
        >
          {m.book_reader_return_chapter({}, { locale })}
        </a>
      )}
      {!page.failed && plan.preview}
    </div>
  );
}

export function ChapterSearch({
  entry,
  children,
  jump,
  actions,
}: {
  entry?: ChapterSearchEntry | undefined;
  children: ReactNode;
  jump?: ReactNode;
  actions?: ReactNode;
}) {
  if (!entry)
    return (
      <>
        {jump}
        {actions}
        {children}
      </>
    );
  return (
    <SearchPanel entry={entry} jump={jump} actions={actions}>
      {children}
    </SearchPanel>
  );
}

function SearchPanel({
  entry,
  children,
  jump,
  actions,
}: {
  entry: ChapterSearchEntry;
  children: ReactNode;
  jump?: ReactNode;
  actions?: ReactNode;
}) {
  const router = useRouter({ warn: false });
  const [visit, setVisit] = useState(entry.visit);
  const [selection, setSelection] = useState<ChapterFilters>(
    entry.visit?.selection ?? (entry.start?.beginRecap ? noFilters : (entry.start ?? noFilters)),
  );
  const [draft, setDraft] = useState(selection);
  const [field, setField] = useState<ChapterFacet>();
  const [panel, setPanel] = useState<'trail' | 'search'>();
  const open = panel === 'search';
  const trail = panel === 'trail';
  const [chosenNames, setChosenNames] = useState(new Map<string, string>());
  const [stopping, setStopping] = useState<{ people: string[]; initial?: true } | undefined>(() =>
    !entry.visit && entry.start?.beginRecap ? { people: entry.start['schema:character'], initial: true } : undefined,
  );
  const copy = characterTrailCopy[entry.book.locale as Locale];
  const trigger = useRef<HTMLButtonElement>(null);
  const trailTrigger = useRef<HTMLButtonElement>(null);
  const leave = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const active = filteredBy(selection);
  const [title, setTitle] = useState(selection.text);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setTitle(draft.text), 250);
    return () => clearTimeout(timer);
  }, [open, draft.text]);
  const close = () => {
    setPanel(undefined);
    setField(undefined);
    setStopping(undefined);
  };
  const restart = () => {
    forgetChapterSearch(visit);
    setVisit(undefined);
  };
  const commit = (next: ChapterFilters) => {
    setSelection(next);
    restart();
    close();
    if (!panel && !stopping) trigger.current?.focus();
  };
  const begin = (people: string[]) => {
    setPanel(undefined);
    setStopping({ people });
  };
  const exit = (next: ChapterFilters) => {
    if (next !== selection) commit(next);
    else close();
    if (!stopping) requestAnimationFrame(() => trailTrigger.current?.focus());
  };
  const checkpoint = stopping && (
    <StoppingPoint
      entry={entry}
      cancel={() => exit(selection)}
      choose={(through, stopNumber) => {
        const next = { ...noFilters, 'schema:character': stopping.people, allCharacters: true, through, stopNumber };
        exit(next);
        const token = crypto.randomUUID();
        const history = router?.history.location.state.__TSR_key ?? null;
        setVisit(
          rememberChapterSearch(entry.book, entry.viewer, {
            token,
            history,
            source: entry.source,
            selection: next,
            publicationCursor: null,
            cursor: null,
            row: stopRow,
            top: 0,
          }),
        );
      }}
    />
  );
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
      {selection.through ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
          <Button className={pill} type="button" size="sm" variant="ghost" ref={leave} onClick={() => exit(noFilters)}>
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {copy.leave}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={pill}
            aria-haspopup="dialog"
            onClick={(event) => {
              opener.current = event.currentTarget;
              begin(selection['schema:character']);
            }}
          >
            {copy.checkpoint}
          </Button>
        </div>
      ) : (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
          {active ? (
            <Button type="button" variant="ghost" size="sm" className={pill} onClick={() => commit(noFilters)}>
              <ArrowLeft className="rtl:rotate-180" aria-hidden />
              {m.book_chapter_search_browse()}
            </Button>
          ) : (
            jump
          )}
          <div
            className={
              jump && !active
                ? 'order-last flex w-full flex-wrap items-center gap-1 @[38rem]:order-none @[38rem]:ms-auto @[38rem]:w-auto'
                : 'ms-auto flex max-w-full flex-wrap items-center gap-1'
            }
          >
            {!active && actions}
            <Button
              type="button"
              ref={trailTrigger}
              size="sm"
              variant={trail ? 'secondary' : 'ghost'}
              className={pill + ' px-2'}
              aria-expanded={trail}
              aria-haspopup="dialog"
              onClick={(event) => {
                opener.current = event.currentTarget;
                const ids = selection['schema:character'];
                setDraft({ ...noFilters, 'schema:character': ids.length < 3 ? ids : [], allCharacters: true });
                setPanel('trail');
              }}
            >
              <UsersRound aria-hidden />
              {copy.trail}
            </Button>
          </div>
          <Button
            type="button"
            ref={trigger}
            size="sm"
            variant={open ? 'secondary' : 'ghost'}
            className={pill + ' min-h-11 min-w-11 px-3'}
            aria-label={m.book_chapter_search_open()}
            title={m.book_chapter_search_open()}
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={(event) => {
              opener.current = event.currentTarget;
              setDraft(selection);
              setTitle(selection.text);
              setPanel('search');
              requestAnimationFrame(() => titleInput.current?.focus());
            }}
          >
            <Search aria-hidden />
            <span className="hidden @[37rem]:inline">{m.book_chapter_search_open()}</span>
          </Button>
        </div>
      )}
      <ResponsiveDialog
        open={!!panel || !!stopping}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={stopping ? copy.recap : trail ? copy.trail : m.book_chapter_search_open()}
        description={<bdi>{entry.book.label}</bdi>}
        closeLabel={m.post_sections_close()}
        finalFocus={() =>
          opener.current?.isConnected ? opener.current : (leave.current ?? trailTrigger.current ?? false)
        }
      >
        {checkpoint}
        {trail && (
          <form
            className="min-w-0 space-y-3 text-sm wrap-anywhere"
            onSubmit={(event) => {
              event.preventDefault();
              if (draft['schema:character'].length) commit(draft);
            }}
          >
            <p>{copy.choose}</p>
            <FacetOptions
              entry={entry}
              field="schema:character"
              input={draft}
              update={setDraft}
              trail
              names={chosenNames}
              named={(item) =>
                setChosenNames((known) =>
                  new Map([...known].filter(([id]) => draft['schema:character'].includes(id))).set(
                    item.id,
                    item.label.value,
                  ),
                )
              }
            />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button type="submit" className={pill} disabled={!draft['schema:character'].length}>
                {draft['schema:character'].length === 2 ? copy.together : copy.all}
              </Button>
              {entry.source.kind === 'catalogue' && (
                <Button
                  type="button"
                  variant="outline"
                  className={pill}
                  disabled={!draft['schema:character'].length}
                  onClick={() => begin(draft['schema:character'])}
                >
                  {copy.recap}
                </Button>
              )}
              <Button type="button" variant="ghost" className={pill} onClick={close}>
                {m.action_cancel()}
              </Button>
            </div>
          </form>
        )}
        {open && (
          <form
            className="min-w-0 space-y-2 wrap-anywhere"
            onSubmit={(event) => {
              event.preventDefault();
              commit({ ...draft, text: draft.text.trim() });
            }}
          >
            <div className="flex max-w-2xl items-center gap-2">
              <Input
                ref={titleInput}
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
            <div className="grid min-w-0 grid-cols-1 divide-y">
              {facets.map((key) => (
                <div className="min-w-0" key={key}>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className={pill + ' w-full justify-between px-2 text-start'}
                    aria-expanded={key === field}
                    onClick={() => setField(field === key ? undefined : key)}
                  >
                    <span>
                      {facetName[key]()} {draft[key].length || null}
                    </span>
                    <ChevronDown aria-hidden className={key === field ? 'rotate-180' : undefined} />
                  </Button>
                  {field === key && (
                    <FacetOptions
                      entry={entry}
                      field={field}
                      input={{ ...draft, text: title }}
                      update={(changed) => setDraft({ ...changed, text: draft.text })}
                    />
                  )}
                </div>
              ))}
            </div>
            {entry.source.kind === 'hosted' && (
              <p className="text-sm text-muted-foreground">{m.book_chapter_search_hosted()}</p>
            )}
          </form>
        )}
      </ResponsiveDialog>
      {active && (
        <SearchResults
          key={JSON.stringify([selection, visit?.token])}
          entry={entry}
          selection={selection}
          visit={visit}
          renderChips={chips}
          restart={restart}
          chosenNames={chosenNames}
          recap={(labels, button) => {
            opener.current = button;
            setChosenNames(
              new Map(
                labels
                  .filter(({ id }) => selection['schema:character'].includes(id))
                  .map(({ id, label }) => [id, label.value]),
              ),
            );
            begin(selection['schema:character']);
          }}
        />
      )}
      {/* A direct recap must not load the ordinary chapter titles behind the stopping-point picker. */}
      {!selection.through && !stopping?.initial && <div hidden={active}>{children}</div>}
    </div>
  );
}

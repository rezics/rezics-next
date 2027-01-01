import { nextVisibleRead, useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { rememberCursor, seenCursor, type CursorHistory } from '../../search/visited-pages';
import { useEffect, useId, useMemo, useState, useRef } from 'react';
import { Search, X } from 'lucide-react';
import type { WorkReleaseCard, WorkReleaseCardField } from '@rezics/client';
import {
  FilterButton,
  FilterChip,
  FilterGroup,
  FilterOption,
  FilterPanel,
  FilterSummary,
} from '@rezics/ui/filter-panel';
import { ReleaseFilterDialog } from './release-filter-dialog';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { languageName } from '../../subject/language';
import { timePresentation, readingDateText } from '../../subject/time-presentation';
import { spoilerLevel } from '../pages/reading-values';
import type { ReleaseArrival } from './native-release-visit';
import { admitWorkReleaseCards } from './work-release-cards';

// A missing field is a separate choice. A withheld or unreadable field never supplies a filter.
const missingLanguage = 'missing-language';
const properties = [
  'schema:inLanguage',
  'wdt:P437',
  'schema:gamePlatform',
  'schema:datePublished',
  'schema:publisher',
] as const;
type Property = (typeof properties)[number] | 'usage';
type Attribute = { value: string; label: string; lang?: string; date?: string };
type Language = Attribute & { platform?: string; usage?: Attribute };
type Attributes = Partial<Record<Property, Attribute[]>> & {
  languages?: Language[];
  classification?: string[];
};
type Filters = Partial<Record<Property, string>>;

export type EditionSelection = { title: string; filters: Filters };

type Edition = {
  printing?: string | undefined;
  id: string;
  statement?: string | { id: string } | undefined;
  label: { text: string };
  gated?: boolean;
};

function key(row: Edition) {
  return `${row.id}:${typeof row.statement === 'string' ? row.statement : row.statement?.id}`;
}

/** Every option comes from a selected field of this membership, never the title's language or the work date. */
function attributes(fields: Record<string, WorkReleaseCardField>, locale: string, level: number): Attributes {
  const result: Attributes = {};
  for (const property of properties) {
    const field = fields[property];
    if (field?.state !== 'available') continue;
    const values = new Map<string, Attribute>();
    for (const statement of field.statements) {
      if (statement.rank === 'deprecated' || statement.value.type !== 'value' || spoilerLevel(statement) > level)
        continue;
      const type = statement.property.data_type;
      const content = statement.value.content;
      if (property === 'schema:datePublished') {
        if (type !== 'time') continue;
        const date = timePresentation(content, locale);
        if (date.state !== 'supported' || !date.structuredDate) continue;
        const year = date.structuredDate.split('-')[0];
        if (year) values.set(date.structuredDate, { value: year, label: year, date: readingDateText(date, locale) });
      } else if (typeof content === 'string') {
        if (property === 'schema:inLanguage') {
          const label = type === 'string' && languageName(content, locale);
          if (label) values.set(content, { value: content, label });
        } else if (type === 'wikibase-item' && Object.hasOwn(field.related, content)) {
          const target = field.related[content];
          if (target?.id === content && target.label?.value.trim())
            values.set(content, { value: content, label: target.label.value, lang: target.label.language });
        }
      }
    }
    if (values.size) result[property] = [...values.values()];
  }
  return result;
}

function releaseAttributes(card: WorkReleaseCard, locale: string, level: number) {
  const o = { locale: locale as never };
  const result = attributes(card.fields, locale, level);
  const platform = card.fields['schema:gamePlatform'];
  const roles = new Map([
    ['rezics:gameInterfaceLanguage', m.game_interface({}, o)],
    ['rezics:gameAudioLanguage', m.game_audio({}, o)],
    ['schema:subtitleLanguage', m.video_player_subtitles({}, o)],
  ]);
  const languages: Language[] = [];
  if (platform.state === 'available') {
    for (const statement of platform.statements) {
      if (statement.rank === 'deprecated' || spoilerLevel(statement) > level || statement.value.type !== 'value')
        continue;
      const id = statement.value.content;
      if (typeof id !== 'string' || !result['schema:gamePlatform']?.some((option) => option.value === id)) continue;
      for (const { property, value } of statement.qualifiers) {
        const usage = roles.get(property.id);
        if (property.id !== 'schema:inLanguage' && !usage) continue;
        if (property.data_type !== 'string' || value.type !== 'value' || typeof value.content !== 'string') continue;
        const label = languageName(value.content, locale);
        if (label)
          languages.push({
            value: value.content,
            label,
            platform: id,
            ...(usage ? { usage: { value: property.id, label: usage } } : {}),
          });
      }
    }
  }
  // A top-level language can describe the only platform. Never distribute it over multiple platforms.
  const sole =
    platform.state === 'available' && platform.statements.length === 1 && !languages.length
      ? result['schema:gamePlatform']?.[0]?.value
      : undefined;
  for (const language of result['schema:inLanguage'] ?? []) {
    if (!languages.some((row) => row.value === language.value))
      languages.push({ ...language, ...(sole ? { platform: sole } : {}) });
  }
  if (!languages.length && card.fields['schema:inLanguage']?.state === 'missing') {
    languages.push({ value: missingLanguage, label: m.book_reader_language_unknown({}, o) });
  }
  result.languages = languages;
  result['schema:inLanguage'] = languages;
  result.usage = languages.flatMap((row) => (row.usage ? [row.usage] : []));
  result.classification = card.membership.qualifiers.flatMap(({ property, value }) => {
    if (
      property.id !== 'wdt:P31' ||
      property.data_type !== 'wikibase-item' ||
      value.type !== 'value' ||
      typeof value.content !== 'string'
    )
      return [];
    const classification = card.related[value.content];
    return classification?.id === value.content && classification.label ? [classification.label.value] : [];
  });
  return result;
}

function fitLines(fields: Attributes | undefined, locale: string) {
  if (!fields) return [];
  const roles = fields.languages ?? [];
  const phrase = (row: Language) => (row.usage ? row.label + ' (' + row.usage.label + ')' : row.label);
  const platforms = fields['schema:gamePlatform'] ?? [];
  const lines = platforms.map((platform) =>
    [platform.label, ...new Set(roles.filter((item) => item.platform === platform.value).map(phrase))].join(' · '),
  );
  const unpaired = roles.filter((item) => !item.platform);
  if (unpaired.length) {
    const prefix =
      platforms.length && unpaired.some((item) => item.value !== missingLanguage)
        ? [m.game_release_language_only({}, { locale: locale as never })]
        : [];
    lines.push([...prefix, ...new Set(unpaired.map(phrase))].join(' · '));
  }
  return lines;
}

export type EditionFacetPage = {
  rows: readonly unknown[];
  cards: unknown;
  items: readonly Edition[];
  next?: string | undefined;
};
export type EditionFacetScan = {
  cursor: string;
  load(cursor: string, signal: AbortSignal): Promise<EditionFacetPage | undefined>;
  show(cursors: string[], trigger: HTMLElement, distance: number): void;
};

type FacetRow = { item: Edition; attributes: Attributes };
function projectFacets(
  page: Pick<EditionFacetPage, 'rows' | 'cards' | 'items'>,
  work: string,
  software: boolean,
  locale: string,
  level: number,
) {
  const read = admitWorkReleaseCards(page.cards, page.rows, work);
  if (read.state !== 'available') return;
  const projected = new Map<string, Attributes>();
  for (const card of read.cards) {
    if (spoilerLevel(card.membership) > level) continue;
    projected.set(
      card.subject + ':' + card.membership.id,
      software ? releaseAttributes(card, locale, level) : attributes(card.fields, locale, level),
    );
  }
  return projected;
}

// Keep only a compact, bounded block of search facets. A hit must re-enter the native stream.
function useLaterFacets(source: Source | undefined, locale: string, level: number) {
  const controller = useRef<AbortController | undefined>(undefined);
  type Block = { rows: FacetRow[]; cursor: string }[];
  const [block, setBlock] = useState<{
    pages: Block;
    next?: string | undefined;
    busy?: boolean;
    incomplete?: boolean;
    depth: number;
    history?: CursorHistory | undefined;
    trail?: string[];
  }>({ pages: [], depth: 0 });
  const first = source?.scan?.cursor;
  useEffect(() => {
    setBlock((current) => (current.history || current.busy || current.incomplete ? { pages: [], depth: 0 } : current));
    return () => {
      controller.current?.abort();
      controller.current = undefined;
    };
  }, [first, source?.work, locale, level]);
  async function more() {
    const scan = source?.scan;
    if (!scan || !source || controller.current || block.busy || (!block.next && (block.history || block.incomplete)))
      return;
    const request = new AbortController();
    controller.current = request;
    setBlock((previous) => ({ ...previous, busy: true }));
    const pages: Block = [];
    let cursor: string | undefined = block.next ?? scan.cursor;
    let incomplete = false;
    let history = block.history;
    const trail = [...(block.trail ?? []), ...block.pages.map((page) => page.cursor)].slice(-12);
    try {
      let reads = 0;
      while (cursor && reads < 4) {
        await nextVisibleRead(request.signal);
        reads++;
        const current: string = cursor;
        const page: EditionFacetPage | undefined = await scan.load(current, request.signal);
        if (request.signal.aborted) return;
        if (!page) {
          incomplete = true;
          break;
        }
        const attributes = projectFacets(page, source.work, true, locale, level);
        if (!attributes && page.items.length) incomplete = true;
        const rows = page.items.flatMap((item) => {
          const facts = !item.gated && attributes?.get(key(item));
          if (!facts) return [];
          // The native item may also contain citations, components and controls. Retain none of them.
          return [
            { item: { id: item.id, label: { text: item.label.text }, statement: item.statement }, attributes: facts },
          ];
        });
        if (page.items.length) pages.push({ cursor: current, rows });
        history = rememberCursor(history, current);
        cursor = page.next;
        if (cursor && (cursor === first || seenCursor(history, cursor))) {
          incomplete = true;
          cursor = undefined;
        }
      }
    } catch {
      incomplete = true;
    } finally {
      if (!request.signal.aborted) {
        controller.current = undefined;
        setBlock({
          pages,
          trail,
          history,
          next: incomplete && !pages.length ? undefined : cursor,
          incomplete,
          depth: block.depth + pages.length,
        });
      }
    }
  }
  return { ...block, more };
}

function EditionFilter({
  property,
  label,
  options,
  value,
  change,
}: {
  property: Property;
  label: string;
  options: Attribute[];
  value: string;
  change: (value: string) => void;
}) {
  const id = useId();
  if (options.length <= 9) {
    // Keep the same number of columns when checking a choice adds an icon.
    const width =
      property === 'schema:datePublished'
        ? 'basis-20 px-2 max-sm:px-2'
        : property === 'schema:publisher'
          ? ''
          : 'basis-[calc(50%_-_0.1875rem)] px-2 max-sm:px-2 @min-[24rem]/choices:basis-[calc(33.333%_-_0.25rem)]';
    return (
      <FilterGroup label={label} layout={property === 'schema:publisher' ? 'list' : 'auto'}>
        {options.map((option) => (
          <FilterOption
            key={option.value}
            className={width}
            selected={value === option.value}
            unrestricted={!option.value}
            onClick={() => change(value === option.value ? '' : option.value)}
          >
            <bdi lang={option.lang}>{option.label}</bdi>
          </FilterOption>
        ))}
      </FilterGroup>
    );
  }
  return (
    <Field className="min-w-0 gap-2 py-4 first:pt-1 last:pb-1">
      <FieldLabel htmlFor={id} className="text-sm font-semibold">
        {label}
      </FieldLabel>
      <Select value={value} items={options} onValueChange={(next) => change(next ?? '')}>
        <SelectTrigger
          id={id}
          aria-label={label}
          className="w-full min-w-0 data-[size=default]:h-auto min-h-9 pointer-coarse:min-h-11 whitespace-normal"
        >
          <SelectValue className="min-w-0 wrap-anywhere" />
        </SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false}>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                <bdi lang={option.lang} className="wrap-anywhere">
                  {option.label}
                </bdi>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

type Source = {
  work: string;
  software?: boolean;
  scan?: EditionFacetScan | undefined;
  paginated?: boolean;
  arrival?: ReleaseArrival | undefined;
  turn?: EditionSelection | undefined;
  rows: readonly unknown[];
  cards: unknown;
  items: readonly Edition[];
  book?: { initial: EditionSelection | undefined; focused: Edition | undefined };
};

/** Keep criteria with the authorized visit. Only the current native page supplies rows and labels. */
export function useEditionFilters(source: Source | undefined, locale: string, level: number) {
  const o = { locale: locale as never };
  const later = useLaterFacets(source, locale, level);
  const cards = useMemo(
    () => (source?.cards ? projectFacets(source, source.work, !!source.software, locale, level) : undefined),
    [source?.cards, source?.rows, source?.work, source?.software, locale, level],
  );
  const values = (item: Edition, property: Property) => (item.gated ? undefined : cards?.get(key(item))?.[property]);
  const ordered: readonly Property[] = source?.software
    ? ['schema:gamePlatform', 'schema:inLanguage', 'usage', 'wdt:P437', 'schema:datePublished', 'schema:publisher']
    : properties;
  const lines = (item: Edition, properties: readonly Property[]) =>
    properties.flatMap((property) => {
      const selected = values(item, property);
      return selected ? [...new Set(selected.map(({ label, date }) => (source?.software && date) || label))] : [];
    });
  const notes = (item: Edition) => lines(item, ordered);
  const printing = (item: Edition) => ({
    byline: lines(
      item,
      ordered.filter((field) => field !== 'schema:publisher'),
    ),
    publishers: lines(item, ['schema:publisher']),
  });
  const namesakes = source?.software
    ? identityPeers(
        source.items.filter((item) => !item.gated),
        (item) => item.id,
        (item) => [item.label.text],
      )
    : undefined;
  const release = (item: Edition) => {
    const fields = cards?.get(key(item));
    const platforms = fields ? fitLines(fields, locale) : [m.game_release_unknown({}, o)];
    const languages = fields?.classification ?? [];
    const date = lines(item, ['schema:datePublished']);
    const format = lines(item, ['wdt:P437']);
    const publishers = lines(item, ['schema:publisher']);
    return {
      platforms,
      languages,
      publishers,
      publication: [...date, ...format, ...publishers],
      // Put the date before a long language list in the menu for two releases with the same title.
      name: namesakes?.has(item.id)
        ? [item.label.text, ...date, ...platforms, ...languages, ...format, ...publishers].join(' · ')
        : item.label.text,
    };
  };
  const items = source?.items ?? [];
  const normalize = (text: string) => text.trim().toLocaleLowerCase(locale);
  function matchesSelection(item: Edition, selection: Filters, query: string, facts = cards?.get(key(item))) {
    const platform = selection['schema:gamePlatform'];
    const language = selection['schema:inLanguage'];
    const usage = selection.usage;
    if (
      source?.software &&
      (usage || language) &&
      !facts?.languages?.some(
        (row) =>
          (!platform || row.value === missingLanguage || row.platform === platform) &&
          (!language || row.value === language) &&
          (!usage || row.usage?.value === usage),
      )
    )
      return false;
    return (
      !item.gated &&
      (!query ||
        normalize(item.label.text).includes(query) ||
        (!!item.printing && normalize(item.printing).includes(query))) &&
      properties.every(
        (property) => !selection[property] || facts?.[property]?.some(({ value }) => value === selection[property]),
      )
    );
  }
  const [initial] = useState(() => {
    const arrival = source?.arrival;
    if (arrival?.selection) {
      const { filters, title } = arrival.selection;
      const exact = items.find((item) => key(item) === arrival.holder + ':' + arrival.statement);
      // Reread and recheck the very same statement before accepting a selection from a previous visit.
      if (exact && matchesSelection(exact, filters, normalize(title))) return arrival.selection;
      return;
    }
    if (source?.software) return source.turn;
    const book = source?.book;
    if (!book?.initial) return;
    const { focused, initial } = book;
    // A changed card must never hide the statement the chapter has returned to.
    if (focused && !matchesSelection(focused, initial.filters, normalize(initial.title))) return;
    return initial;
  });
  const [filters, setFilters] = useState<Filters>(initial?.filters ?? {});
  const [title, setTitle] = useState(initial?.title ?? '');
  const query = normalize(title);
  const filtered = !!query || !!filters.usage || properties.some((property) => !!filters[property]);
  const selection = filtered ? { title, filters } : undefined;
  const matches = (item: Edition) => !filtered || matchesSelection(item, filters, query);
  // Title-only searches also need the later-page evidence offered when opening Filters.
  const scan = source?.scan;
  useVisibleRead(
    JSON.stringify([scan?.cursor, query]),
    scan && filtered && !later.history && !later.busy && !later.incomplete ? 250 : null,
    () => void later.more(),
  );
  if (
    !source ||
    (!filtered && !initial && !source.scan && (!items.length || (items.length === 1 && !source.paginated)))
  )
    return { controls: null, matches, notes, printing, release, selectionKey: '' };

  const shown = items.filter(matches).length;
  const showUnspecified = { ...filters, usage: '', 'schema:inLanguage': missingLanguage };
  const canRecover =
    source.software &&
    !shown &&
    !!filters['schema:inLanguage'] &&
    items.some((item) => matchesSelection(item, showUnspecified, query));
  const allLanguages = { ...filters, usage: '', 'schema:inLanguage': '' };
  const canCheckPackages =
    source.software &&
    !!filters['schema:inLanguage'] &&
    items.some(
      (item) =>
        !matches(item) &&
        matchesSelection(item, allLanguages, query) &&
        values(item, 'schema:inLanguage')?.some((option) => option.value !== missingLanguage),
    );
  const labels: Record<Property, string> = {
    usage: m.game_language_use({}, o),
    'schema:inLanguage': m.catalogue_file_language({}, o),
    'schema:datePublished': m.correction_year({}, o),
    'schema:publisher': source.book ? m.literary_edition_catalogue_publisher({}, o) : m.release_search_publisher({}, o),
    'wdt:P437': m.literary_edition_compare_format({}, o),
    'schema:gamePlatform': m.game_reader_compare_platform_label({}, o),
  };
  const selectors: Selector[] = ordered.flatMap((property) => {
    const distinct = new Map<string, Attribute>();
    for (const item of items) for (const option of values(item, property) ?? []) distinct.set(option.value, option);
    if (source.scan) {
      for (const page of later.pages)
        for (const row of page.rows)
          for (const option of row.attributes[property] ?? []) distinct.set(option.value, option);
    }
    const carried = filters[property];
    const peers = identityPeers(
      [...distinct.values()],
      (item) => item.value,
      (item) => [item.label],
    );
    if (carried && !distinct.has(carried)) {
      // A target summary can disappear on replacement. Only a scalar choice still names itself.
      const name =
        property === 'schema:inLanguage'
          ? carried === missingLanguage
            ? m.book_reader_language_unknown({}, o)
            : languageName(carried, locale)
          : property === 'schema:datePublished'
            ? carried
            : undefined;
      distinct.set(carried, { value: carried, label: name || m.literary_edition_absent({}, o) });
    }
    if (
      !distinct.size ||
      (property !== 'usage' &&
        !source.paginated &&
        !carried &&
        distinct.size === 1 &&
        items.every((item) => values(item, property)?.length))
    )
      return [];
    const options = [...distinct.values()].sort((left, right) =>
      property === 'schema:datePublished'
        ? Number(right.value) - Number(left.value)
        : left.label.localeCompare(right.label, locale),
    );
    const choices = options.map((option) =>
      peers.has(option.value)
        ? { ...option, label: option.label + ' · ' + shortenIdentifier(option.value, peers.get(option.value)) }
        : option,
    );
    return [
      {
        property,
        label: labels[property],
        active: choices.find((option) => option.value === carried),
        options: [{ value: '', label: m.library_state_all({}, o) }, ...choices],
      },
    ];
  });
  const hit =
    source.scan && filtered
      ? later.pages.findIndex((page) =>
          page.rows.some(({ item, attributes }) => matchesSelection(item, filters, query, attributes)),
        )
      : -1;
  const scope = source.scan && (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
      {later.busy ? (
        <span role="status">{m.candidate_loading({}, o)}</span>
      ) : (
        later.pages.length > 0 && (
          <span>
            {later.pages.length === 1
              ? m.game_release_scope_one({}, o)
              : m.game_release_scope({ count: later.pages.length }, o)}
          </span>
        )
      )}
      {later.incomplete && <span>{m.game_release_unknown({}, o)}</span>}
      {!later.busy && later.next && (
        <Button
          type="button"
          variant="link"
          className="ui-touch-target h-auto px-0 whitespace-normal"
          onClick={later.more}
        >
          {m.game_check_later({}, o)}
        </Button>
      )}
    </div>
  );
  const controls = (
    <>
      <EditionControls
        scan={source.scan && !later.history && !later.incomplete ? later.more : undefined}
        scope={scope}
        {...(source.software ? { placeholder: m.save_to_rezics_find({}, o) } : {})}
        searchLabel={source.book ? m.literary_edition_find({}, o) : m.thread_saved_discussions_search({}, o)}
        title={title}
        setTitle={setTitle}
        locale={locale}
        shown={shown}
        total={items.length}
        selectors={selectors}
        filters={filters}
        setFilters={setFilters}
        checkPackages={canCheckPackages ? allLanguages : undefined}
        recover={canRecover ? showUnspecified : undefined}
      />
      {filtered && scope}
      {hit >= 0 && (
        <Button
          type="button"
          variant="link"
          className="ui-touch-target h-auto px-0 whitespace-normal"
          onClick={(event) =>
            source.scan?.show(
              [...(later.trail ?? []), ...later.pages.slice(0, hit + 1).map((page) => page.cursor)],
              event.currentTarget,
              later.depth - later.pages.length + hit + 1,
            )
          }
        >
          {m.game_later_match({}, o)}
        </Button>
      )}
    </>
  );
  return {
    controls,
    matches,
    notes,
    printing,
    release,
    selection,
    restored: !!initial,
    selectionKey: JSON.stringify([query, ...ordered.map((property) => filters[property] || '')]),
  };
}

type Selector = { property: Property; label: string; active: Attribute | undefined; options: Attribute[] };

/** Draft choices belong to the current page, independent of committed criteria and row inspection. */
function EditionControls({
  scan,
  scope,
  searchLabel,
  placeholder = searchLabel,
  title,
  setTitle,
  locale,
  shown,
  total,
  selectors,
  filters,
  setFilters,
  checkPackages,
  recover,
}: {
  scan?: (() => void) | undefined;
  scope?: React.ReactNode;
  searchLabel: string;
  placeholder?: string;
  title: string;
  setTitle(title: string): void;
  locale: string;
  shown: number;
  total: number;
  selectors: Selector[];
  filters: Filters;
  setFilters(filters: Filters): void;
  checkPackages: Filters | undefined;
  recover: Filters | undefined;
}) {
  const o = { locale: locale as never };
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [draft, edit] = useState<Filters>();
  const clear = m.favorites_filter_clear({}, o);
  const description = scope ? m.game_release_filter({}, o) : m.favorites_filter_page({}, o);
  const more = useRef<HTMLElement | null>(null);
  const selected = selectors.flatMap(({ property, label, active }) => (active ? [{ property, label, active }] : []));
  const apply = (selection: Filters) => {
    setFilters(selection);
    queueMicrotask(() => (trigger.current ?? search.current)?.focus());
  };
  const languageChoice = (label: string, selection: Filters) => (
    <Button
      type="button"
      variant="link"
      className="ui-control h-auto max-w-full text-start px-0 whitespace-normal underline"
      onClick={() => apply(selection)}
    >
      {label}
    </Button>
  );
  return (
    <fieldset className="min-w-0 space-y-2" data-slot="edition-page-filters">
      <legend className="sr-only">{description}</legend>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 grow basis-80 items-center gap-2">
          <InputGroup className="min-w-0 max-w-md max-md:h-11 pointer-coarse:h-11">
            <InputGroupInput
              ref={search}
              dir="auto"
              autoComplete="off"
              aria-label={searchLabel}
              maxLength={256}
              placeholder={placeholder}
              type="search"
              value={title}
              className="max-md:h-11 pointer-coarse:h-11 [&::-webkit-search-cancel-button]:hidden"
              onChange={(event) => setTitle(event.currentTarget.value)}
            />
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            {title && (
              <InputGroupButton
                size="icon-sm"
                className="ui-touch-target shrink-0"
                aria-label={m.header_search_clear({}, o)}
                onClick={() => {
                  setTitle('');
                  search.current?.focus();
                }}
              >
                <X aria-hidden />
              </InputGroupButton>
            )}
          </InputGroup>
          {(selectors.length > 0 || !!scan || !!scope) && (
            <FilterButton
              ref={trigger}
              label={m.search_filters({}, o)}
              count={selected.length ? selected.length.toLocaleString(locale) : undefined}
              aria-haspopup="dialog"
              aria-expanded={!!draft}
              onClick={() => {
                more.current = null;
                scan?.();
                edit(filters);
              }}
            />
          )}
        </div>
        <p role="status" className="text-sm text-muted-foreground">
          {m.favorites_filter_count({ shown, total }, o)}
        </p>
      </div>
      {selected.length > 0 && (
        <FilterSummary
          label={m.search_filters({}, o)}
          moreLabel={(count) => m.search_filters_overflow({ count }, o)}
          onMore={() => {
            more.current = document.activeElement?.closest<HTMLElement>('[data-filter-more]') ?? null;
            edit(filters);
          }}
          clear={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={clear}
              className="ui-control-sm px-1.5 text-muted-foreground"
              onClick={() => apply({})}
            >
              {m.search_filter_clear_short({}, o)}
            </Button>
          }
        >
          {selected.map(({ property, label, active }) => (
            <FilterChip
              key={property}
              aria-label={m.board_watch_remove_choice({ field: label, name: active.label }, o)}
              onClick={() => apply({ ...filters, [property]: '' })}
            >
              {active.label === m.literary_edition_absent({}, o) && label + ' · '}
              <bdi lang={active.lang}>{active.label}</bdi>
            </FilterChip>
          ))}
        </FilterSummary>
      )}
      {(selectors.length > 0 || !!scan || !!scope) && (
        <ReleaseFilterDialog
          open={!!draft}
          locale={locale}
          description={description}
          finalFocus={() =>
            more.current?.isConnected && !more.current.inert
              ? more.current
              : (trigger.current ?? search.current ?? false)
          }
          clear={() => edit({})}
          close={() => edit(undefined)}
          apply={() => {
            if (draft) setFilters(draft);
          }}
        >
          {scope && <div className="pb-3">{scope}</div>}
          <FilterPanel placement="stack" className="@container/choices">
            {selectors.map(({ property, label, options }) => (
              <EditionFilter
                key={property}
                property={property}
                label={label}
                options={options}
                value={draft?.[property] ?? ''}
                change={(value) => edit({ ...draft, [property]: value })}
              />
            ))}
          </FilterPanel>
        </ReleaseFilterDialog>
      )}
      {checkPackages && languageChoice(m.game_reader_all_languages({}, o), checkPackages)}
      {recover && languageChoice(m.game_reader_missing_language({}, o), recover)}
    </fieldset>
  );
}

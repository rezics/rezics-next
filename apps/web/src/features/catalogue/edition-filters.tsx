import { useId, useMemo, useState, useRef } from 'react';
import { Search, X } from 'lucide-react';
import type { WorkReleaseCardField } from '@rezics/client';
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
type Property = (typeof properties)[number];
type Attribute = { value: string; label: string; lang?: string; date?: string };
type Attributes = Partial<Record<Property, Attribute[]>>;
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
  const cards = useMemo(() => {
    const byMembership = new Map<string, Attributes>();
    if (!source?.cards) return byMembership;
    const read = admitWorkReleaseCards(source.cards, source.rows, source.work);
    if (read.state === 'available') {
      for (const card of read.cards) {
        if (spoilerLevel(card.membership) > level) continue;
        const fields = attributes(card.fields, locale, level);
        if (source.software && card.fields['schema:inLanguage']?.state === 'missing') {
          fields['schema:inLanguage'] = [
            { value: missingLanguage, label: m.book_reader_language_unknown({}, { locale: locale as never }) },
          ];
        }
        byMembership.set(`${card.subject}:${card.membership.id}`, fields);
      }
    }
    return byMembership;
  }, [source?.cards, source?.rows, source?.work, source?.software, locale, level]);
  const values = (item: Edition, property: Property) => (item.gated ? undefined : cards.get(key(item))?.[property]);
  const ordered: readonly Property[] = source?.software
    ? ['schema:gamePlatform', 'schema:inLanguage', 'wdt:P437', 'schema:datePublished', 'schema:publisher']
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
    const platforms = lines(item, ['schema:gamePlatform']);
    const languages = lines(item, ['schema:inLanguage']);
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
  function matchesSelection(item: Edition, selection: Filters, query: string) {
    return (
      !item.gated &&
      (!query ||
        normalize(item.label.text).includes(query) ||
        (!!item.printing && normalize(item.printing).includes(query))) &&
      properties.every(
        (property) =>
          !selection[property] || values(item, property)?.some(({ value }) => value === selection[property]),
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
  const filtered = !!query || properties.some((property) => !!filters[property]);
  const selection = filtered ? { title, filters } : undefined;
  const matches = (item: Edition) => !filtered || matchesSelection(item, filters, query);
  if (!source || (!filtered && !initial && (!items.length || (items.length === 1 && !source.paginated))))
    return { controls: null, matches, notes, printing, release, selectionKey: '' };

  const shown = items.filter(matches).length;
  const showUnspecified = { ...filters, 'schema:inLanguage': missingLanguage };
  const canRecover =
    source.software &&
    !shown &&
    !!filters['schema:inLanguage'] &&
    items.some((item) => matchesSelection(item, showUnspecified, query));
  const allLanguages = { ...filters, 'schema:inLanguage': '' };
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
    'schema:inLanguage': m.catalogue_file_language({}, o),
    'schema:datePublished': m.correction_year({}, o),
    'schema:publisher': source.book ? m.literary_edition_catalogue_publisher({}, o) : m.release_search_publisher({}, o),
    'wdt:P437': m.literary_edition_compare_format({}, o),
    'schema:gamePlatform': m.game_reader_compare_platform_label({}, o),
  };
  const selectors: Selector[] = ordered.flatMap((property) => {
    const distinct = new Map<string, Attribute>();
    for (const item of items) for (const option of values(item, property) ?? []) distinct.set(option.value, option);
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
      (!source.paginated && !carried && distinct.size === 1 && items.every((item) => values(item, property)?.length))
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
  const controls = (
    <EditionControls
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
  );
  return {
    controls,
    matches,
    notes,
    printing,
    release,
    selection,
    restored: !!initial,
    selectionKey: JSON.stringify([query, ...properties.map((property) => filters[property] || '')]),
  };
}

type Selector = { property: Property; label: string; active: Attribute | undefined; options: Attribute[] };

/** Draft choices belong to the current page, independent of committed criteria and row inspection. */
function EditionControls({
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
      <legend className="sr-only">{m.favorites_filter_page({}, o)}</legend>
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
          {selectors.length > 0 && (
            <FilterButton
              ref={trigger}
              label={m.search_filters({}, o)}
              count={selected.length ? selected.length.toLocaleString(locale) : undefined}
              aria-haspopup="dialog"
              aria-expanded={!!draft}
              onClick={() => {
                more.current = null;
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
      {selectors.length > 0 && (
        <ReleaseFilterDialog
          open={!!draft}
          locale={locale}
          description={m.favorites_filter_page({}, o)}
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

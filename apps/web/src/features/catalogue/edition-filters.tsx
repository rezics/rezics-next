import { useId, useMemo, useState, useRef, type Ref } from 'react';
import type { WorkReleaseCardField } from '@rezics/client';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { languageName } from '../../subject/language';
import { timePresentation, readingDateText } from '../../subject/time-presentation';
import { spoilerLevel } from '../pages/reading-values';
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
  label,
  options,
  value,
  change,
  trigger,
}: {
  trigger?: Ref<HTMLButtonElement> | undefined;
  label: string;
  options: Attribute[];
  value: string;
  change: (value: string) => void;
}) {
  const id = useId();
  return (
    <Field className="min-w-0 gap-1">
      <FieldLabel htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </FieldLabel>
      <Select value={value} items={options} onValueChange={(next) => change(next ?? '')}>
        <SelectTrigger
          ref={trigger}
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
  rows: readonly unknown[];
  cards: unknown;
  items: readonly Edition[];
  book?: { initial: EditionSelection | undefined; focused: Edition | undefined };
};

/** Mounted within one authorized stream window. Filtering never advances a cursor or requests another page. */
export function useEditionFilters(source: Source | undefined, locale: string, level: number) {
  const languageTrigger = useRef<HTMLButtonElement>(null);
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
  const release = (item: Edition) => ({
    platforms: lines(item, ['schema:gamePlatform']),
    languages: lines(item, ['schema:inLanguage']),
    publication: lines(item, ['schema:datePublished', 'wdt:P437', 'schema:publisher']),
  });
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
  const selection = source?.book && filtered ? { title, filters } : undefined;
  const matches = (item: Edition) => !filtered || matchesSelection(item, filters, query);
  if (items.length < 2 && !initial) return { controls: null, matches: () => true, notes, release, selectionKey: '' };

  const shown = items.filter(matches).length;
  const showUnspecified = { ...filters, 'schema:inLanguage': missingLanguage };
  const canRecover =
    source?.software &&
    !shown &&
    filters['schema:inLanguage'] &&
    items.some((item) => matchesSelection(item, showUnspecified, query));
  const allLanguages = { ...filters, 'schema:inLanguage': '' };
  const canCheckPackages =
    source?.software &&
    filters['schema:inLanguage'] &&
    items.some(
      (item) =>
        !matches(item) &&
        matchesSelection(item, allLanguages, query) &&
        values(item, 'schema:inLanguage')?.some((option) => option.value !== missingLanguage),
    );
  const labels: Record<Property, string> = {
    'schema:inLanguage': m.catalogue_file_language({}, o),
    'schema:datePublished': m.correction_year({}, o),
    'schema:publisher': m.release_search_publisher({}, o),
    'wdt:P437': m.literary_edition_compare_format({}, o),
    'schema:gamePlatform': m.game_reader_compare_platform_label({}, o),
  };
  const selectors = ordered.flatMap((property) => {
    const distinct = new Map<string, Attribute>();
    for (const item of items) for (const option of values(item, property) ?? []) distinct.set(option.value, option);
    const carried = initial?.filters[property];
    if (carried && filters[property] === carried && !distinct.has(carried)) {
      // Language and year have their own labels. Avoid replaying another window’s target summaries.
      const name =
        property === 'schema:inLanguage'
          ? languageName(carried, locale)
          : property === 'schema:datePublished'
            ? carried
            : undefined;
      distinct.set(carried, { value: carried, label: name || m.literary_edition_absent({}, o) });
    }
    if (!distinct.size || (!carried && distinct.size === 1 && items.every((item) => values(item, property)?.length)))
      return [];
    const options = [...distinct.values()].sort((left, right) =>
      property === 'schema:datePublished'
        ? Number(right.value) - Number(left.value)
        : left.label.localeCompare(right.label, locale),
    );
    return [
      {
        property,
        active: options.find((option) => option.value === filters[property])?.label,
        control: (
          <EditionFilter
            key={property}
            trigger={property === 'schema:inLanguage' ? languageTrigger : undefined}
            label={labels[property]}
            options={[{ value: '', label: m.library_state_all({}, o) }, ...options]}
            value={filters[property] ?? ''}
            change={(value) => setFilters((previous) => ({ ...previous, [property]: value }))}
          />
        ),
      },
    ];
  });
  const primary = selectors.filter(
    ({ property }) => property === 'schema:gamePlatform' || property === 'schema:inLanguage',
  );
  const extra = selectors.filter((row) => !primary.includes(row));
  const compact = !!source?.software && !!primary.length && (items.length > 4 || extra.length > 1);
  const selectorGrid = 'grid min-w-0 grid-cols-2 gap-3 empty:hidden sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]';
  const searchLabel = source?.book ? m.literary_edition_find({}, o) : m.thread_saved_discussions_search({}, o);
  const find = (!source?.software || items.length > 4) && (
    <Input
      aria-label={searchLabel}
      maxLength={source?.book ? 256 : undefined}
      placeholder={searchLabel}
      type="search"
      value={title}
      onChange={(event) => setTitle(event.currentTarget.value)}
    />
  );
  const languageChoice = (label: string, selection: Filters) => (
    <Button
      type="button"
      variant="link"
      className="ui-control h-auto max-w-full text-start px-0 whitespace-normal underline"
      onClick={() => {
        setFilters(selection);
        languageTrigger.current?.focus();
      }}
    >
      {label}
    </Button>
  );
  const controls = (
    <fieldset className="min-w-0 space-y-3" data-slot="edition-page-filters">
      <legend className="sr-only">{m.favorites_filter_page({}, o)}</legend>
      {!compact && find}
      <div className={selectorGrid}>{(compact ? primary : selectors).map(({ control }) => control)}</div>
      {compact && (
        <NativeDisclosure
          label={[
            ...(find ? [query ? title : m.library_column_title({}, o)] : []),
            ...extra.map(({ property, active }) => active ?? labels[property]),
          ].join(' · ')}
        >
          <div className="space-y-3">
            {find}
            <div className={selectorGrid}>{extra.map(({ control }) => control)}</div>
          </div>
        </NativeDisclosure>
      )}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p role="status">{m.favorites_filter_count({ shown, total: items.length }, o)}</p>
        <Button
          className="ui-control-sm"
          size="sm"
          variant="ghost"
          type="button"
          disabled={!filtered}
          onClick={() => {
            setTitle('');
            setFilters({});
          }}
        >
          {m.favorites_filter_clear({}, o)}
        </Button>
      </div>
      {canCheckPackages && languageChoice(m.game_reader_all_languages({}, o), allLanguages)}
      {canRecover && languageChoice(m.game_reader_missing_language({}, o), showUnspecified)}
    </fieldset>
  );
  return {
    controls,
    matches,
    notes,
    release,
    selection,
    restored: !!initial,
    selectionKey: JSON.stringify([query, filters]),
  };
}

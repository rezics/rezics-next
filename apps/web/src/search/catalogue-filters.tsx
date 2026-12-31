import { FILTER_LIMITS, type BookCharacterBand, type FilterDocument } from '@rezics/filter';
import { FilterGroup, FilterLink, FilterOption, FilterPanel, type FilterPlacement } from '@rezics/ui/filter-panel';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { BookCharacterChoices } from '../subject/book-character-choices';
import { assetFormatName, assetValueLabel, releasedCodeOptions } from '../features/catalogue/asset-codes';
import type { ConditionMetadata } from './contracts/condition-metadata';
import type { RefinementProperty, RefinementData } from './refinement/model';
import type { FacetPage } from './refinement/request';
import { tagLabels } from './book-criteria';
import { bookConditions, bookKeywords, type BookTag } from './book-criteria-model';
import { languageDisplayName } from './language-display-name';
import { localizedLabel } from './results';

type Values = FacetPage['facets'][number]['values'];
type Choice = { value: string; name: string };
type Group = { property: string; label: string; choices: Choice[]; list: boolean };
type Facets = Record<string, string[]>;

/** Only offer values from the active release, its matching facet window or validated page examples.
 * The full property and value pagers live in the editor. */
export function catalogueGroups({
  metadata,
  fields,
  initial,
  examples,
  pageValues,
  selected,
  selectedLabel,
  labels,
  locale,
}: {
  metadata: ConditionMetadata;
  fields: readonly RefinementProperty[];
  initial: RefinementData['initial'];
  examples?: ReadonlyMap<string, Values> | undefined;
  pageValues?: ReadonlyMap<string, string[]> | undefined;
  selected: Facets;
  selectedLabel(property: string, value: string): string | undefined;
  labels(property: string): string | undefined;
  locale: Locale;
}): Group[] {
  const groups: Group[] = [];
  for (const field of fields) {
    if (field.mode !== 'values') continue;
    const { property } = field;
    const definition = metadata.properties[property];
    const codes = definition?.datatype === 'string' ? releasedCodeOptions(definition.value?.pattern) : [];
    const entries =
      initial?.status === 'ready'
        ? initial.page.facets.find((entry) => entry.property === property)?.values
        : examples?.get(property);
    const values = new Map<string, string>();
    for (const entry of entries ?? []) {
      const name = localizedLabel(entry.labels, locale).text.trim();
      if (name || field.datatype !== 'wikibase-item') values.set(entry.value, name);
    }
    for (const code of pageValues?.get(property) ?? codes) if (!values.has(code)) values.set(code, '');
    // An applied value can be absent from this window. Keep it removable, without proposing an undisclosed item.
    for (const value of selected[property] ?? []) {
      if (values.has(value)) continue;
      const label = selectedLabel(property, value);
      if (label || field.datatype !== 'wikibase-item') values.set(value, label ?? '');
    }
    if (!values.size) continue;
    const choices = [...values].map(([value, text]) => ({
      value,
      name:
        property === 'schema:inLanguage'
          ? languageDisplayName(value, locale)
          : (property === 'schema:encodingFormat' && assetFormatName(value)) ||
            assetValueLabel(property, value, locale) ||
            text ||
            value,
    }));
    const peers = identityPeers(
      choices,
      (item) => item.value,
      (item) => [item.name],
    );
    for (const item of choices)
      if (peers.has(item.value)) item.name += ' · ' + shortenIdentifier(item.value, peers.get(item.value));
    groups.push({
      property,
      list: property === 'schema:publisher' || property === 'schema:translator',
      label: labels(property) || localizedLabel(field.labels, locale).text || property,
      choices,
    });
  }
  return groups;
}

export type CatalogueChange =
  | { facets: Facets }
  | { condition: FilterDocument | undefined }
  | { lengths: BookCharacterBand[] };
type Selection = { facets: Facets; condition?: FilterDocument | undefined };

function changeFacet(facets: Facets, property: string, value?: string) {
  const current = facets[property] ?? [];
  const next = !value ? [] : current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
  const result = { ...facets };
  if (next.length) result[property] = next;
  else delete result[property];
  return result;
}

type Choices = {
  groups: Group[];
  lengths?: { selected: BookCharacterBand[]; custom: boolean } | undefined;
  tags?: ReadonlyMap<string, string> | undefined;
};

/** A finite row belongs beside the results toolbar. Keep growing vocabularies beside the list. */
export function cataloguePanels({ groups, lengths, tags }: Choices) {
  const tagChoices = tags ? groups.find((group) => group.property === bookKeywords)?.choices : undefined;
  const regular = groups.filter((group) => !tags || group.property !== bookKeywords);
  const visible = regular.slice(0, 4);
  const row = !lengths && visible.find((group) => !group.list && group.choices.length <= 6);
  const side = visible.filter((group) => group !== row);
  return {
    side: side.length || tags ? { groups: side, tags, tagChoices } : undefined,
    top: lengths || row ? { groups: row ? [row] : [], lengths } : undefined,
    stack: { groups: regular.slice(0, 6), lengths, tags, tagChoices },
  };
}

// Keep ordinary names short, but disambiguate repeated identities and non-default meanings.
export function catalogueTagName(
  tag: BookTag,
  picked: readonly BookTag[],
  labels: ReadonlyMap<string, string>,
  locale: Locale,
  choices: Choice[] = [],
) {
  const text = (id: string) =>
    choices.find((item) => item.value === id)?.name || labels.get(id) || shortenIdentifier(id);
  const name = text(tag.id);
  const peers = picked.filter((item) => text(item.id) === name);
  const detail = peers.length > 1 && tag.scheme ? text(tag.scheme) : undefined;
  const short = peers.some((item) => item.id !== tag.id)
    ? shortenIdentifier(
        tag.id,
        peers.map((item) => item.id),
      )
    : undefined;
  return [name, short, detail, tag.includeChildren && m.search_book_descendants({}, { locale })]
    .filter(Boolean)
    .join(' · ');
}

type Props = Choices & {
  placement: FilterPlacement;
  locale: Locale;
  selection: Selection;
  tagChoices?: Choice[] | undefined;
  moreTags?: ReactNode;
} & ({ hrefFor(change: CatalogueChange): string | undefined } | { onChange(change: CatalogueChange): void });

export function CatalogueFilters(props: Props) {
  const { placement, locale, groups, selection, lengths, tags, tagChoices = [], moreTags } = props;
  const book = bookConditions(selection.condition);
  const [excluded, setExcluded] = useState(() => book.tags.length > 0 && book.tags.every((tag) => tag.excluded));
  const options = { locale };
  function choice(
    key: string,
    name: string,
    selected: boolean,
    change: CatalogueChange,
    disabled = false,
    negative = false,
    action?: string,
  ) {
    const unrestricted = key === 'any';
    if ('hrefFor' in props) {
      const href = disabled ? undefined : props.hrefFor(change);
      return (
        <FilterLink
          key={key}
          selected={selected}
          unrestricted={unrestricted}
          excluded={negative}
          aria-label={action}
          href={href}
          aria-disabled={!href || undefined}
        >
          {name}
        </FilterLink>
      );
    }
    return (
      <FilterOption
        key={key}
        selected={selected}
        unrestricted={unrestricted}
        excluded={negative}
        aria-label={action}
        disabled={disabled}
        onClick={() => props.onChange(change)}
      >
        {name}
      </FilterOption>
    );
  }
  function group({ property, label, choices, list }: Group) {
    const picked = selection.facets[property] ?? [];
    const entries = [...choices].sort((a, b) => Number(picked.includes(b.value)) - Number(picked.includes(a.value)));
    return (
      <FilterGroup key={property} label={label} layout={list ? 'list' : 'auto'}>
        {choice('any', m.search_book_band_any({}, options), !picked.length, {
          facets: changeFacet(selection.facets, property),
        })}
        {entries.slice(0, Math.max(picked.length, placement === 'stack' ? 15 : 8)).map(({ value, name }) => {
          const selected = picked.includes(value);
          return choice(
            'value:' + value,
            name,
            selected,
            { facets: changeFacet(selection.facets, property, value) },
            !selected && picked.length >= FILTER_LIMITS.in,
          );
        })}
      </FilterGroup>
    );
  }

  const availableTags = tagChoices.filter((item) => !book.tags.some((tag) => tag.id === item.value));
  const fullTag = tags && tagLabels(book.tags, tags, options);
  function tagButton(tag: BookTag, name: string, index?: number) {
    const mode = (tag.excluded ? m.search_book_exclude : m.search_book_include)({}, options);
    const caption = mode + ' ' + name;
    const selected = index !== undefined;
    // One key per quick choice preserves keyboard focus as it moves into the applied set.
    // An authored predicate may include the same tag more than once.
    const duplicate = selected && book.tags.some((entry) => entry.id === tag.id && entry.index !== index);
    return choice(
      duplicate ? 'clause:' + index : 'tag:' + tag.id,
      selected && tag.excluded ? caption : name,
      selected,
      { condition: selected ? book.without(index) : book.add(tag) },
      false,
      tag.excluded,
      selected ? m.refinement_remove({ value: fullTag?.(tag) ?? caption }, options) : caption,
    );
  }
  return (
    <FilterPanel placement={placement}>
      {lengths && (
        <BookCharacterChoices
          locale={locale}
          compact
          {...lengths}
          {...('hrefFor' in props
            ? { hrefFor: (lengths: BookCharacterBand[]) => props.hrefFor({ lengths }) }
            : { onChange: (lengths: BookCharacterBand[]) => props.onChange({ lengths }) })}
        />
      )}
      {groups.map(group)}
      {tags && (
        <FilterGroup
          label={m.search_book_tags({}, options)}
          labelAction={
            <div className="flex flex-wrap gap-x-3.5">
              {[false, true].map((negative) => {
                return (
                  <button
                    key={String(negative)}
                    type="button"
                    className="ui-touch-target min-h-8 border-b-2 border-transparent text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destination aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-foreground"
                    aria-label={
                      m.search_book_tags({}, options) +
                      ' · ' +
                      (negative ? m.search_book_exclude : m.search_book_include)({}, options)
                    }
                    aria-pressed={negative === excluded}
                    onClick={() => setExcluded(negative)}
                  >
                    {(negative ? m.search_book_exclude : m.search_book_include)({}, options)}
                  </button>
                );
              })}
            </div>
          }
        >
          {[
            ...book.tags.map((tag) =>
              tagButton(tag, catalogueTagName(tag, book.tags, tags, locale, tagChoices), tag.index),
            ),
            ...availableTags
              .slice(0, placement === 'stack' ? 12 : 5)
              .map(({ value, name }) => tagButton({ id: value, includeChildren: false, excluded }, name)),
          ]}
          {moreTags}
        </FilterGroup>
      )}
    </FilterPanel>
  );
}

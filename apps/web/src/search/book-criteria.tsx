import { useId, type KeyboardEvent, type ReactNode } from 'react';
import type { FilterDocument, FilterRange } from '@rezics/filter';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { XIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { locales } from '../paraglide/runtime.js';
import { useSubjectLabels, type Labels } from '../subject/public-labels';
import { ConditionConceptPicker } from './condition-concept-picker';
import type { ConditionConceptLookup } from './condition-concept-model';
import {
  bookCharacters,
  bookChapters,
  bookConditions,
  bookKeywords,
  type BookCount,
  type BookTag,
} from './book-criteria-model';
import type { RangeDraft, RangeDraftState } from './refinement/range-draft';

type Options = { locale: (typeof locales)[number] };

function countLabel(property: BookCount, options: Options) {
  if (property === bookCharacters) return m.search_book_characters({}, options);
  return property === bookChapters ? m.search_book_chapters({}, options) : m.search_book_words({}, options);
}

export function countRangeLabel(property: BookCount, range: FilterRange, options: Options) {
  const format = (bound: number | string) => {
    const digits = String(bound);
    if (
      property === bookCharacters &&
      digits.length > 4 &&
      digits.endsWith('0000') &&
      (options.locale === 'zh-Hans' || options.locale === 'zh-Hant')
    )
      return digits.slice(0, -4) + (options.locale === 'zh-Hans' ? '万' : '萬');
    return BigInt(digits).toLocaleString(options.locale);
  };
  const bounds =
    range.gte === undefined
      ? '≤ ' + format(range.lte!)
      : range.lte === undefined
        ? '≥ ' + format(range.gte)
        : format(range.gte) + '–' + format(range.lte);
  return countLabel(property, options) + ' ' + bounds;
}

export function tagLabels(tags: readonly BookTag[], labels: Labels, options: Options) {
  const ids = [...new Set(tags.flatMap(({ id, scheme }) => [id, scheme]))];
  const peers = identityPeers(
    ids,
    (id) => id,
    (id) => [labels.get(id)],
  );
  const name = (id: string) => {
    const label = labels.get(id);
    if (!label || label === id) return shortenIdentifier(id, ids);
    return peers.has(id) ? label + ' · ' + shortenIdentifier(id, peers.get(id)) : label;
  };
  return (tag: BookTag) => {
    const text = [
      name(tag.id),
      name(tag.scheme),
      ...(tag.includeChildren ? [m.search_book_descendants({}, options)] : []),
    ].join(' · ');
    return tag.excluded
      ? m.search_book_tag_excluded({ tag: text }, options)
      : m.search_book_tag_required({ tag: text }, options);
  };
}

/** Resolve public names in bounded batches, including on a page with no facet values. */
export function useBookTagLabels(tags: readonly BookTag[], enabled: boolean) {
  return useSubjectLabels(enabled ? [...new Set(tags.flatMap(({ id, scheme }) => [id, scheme]))] : []);
}

export function MoreFilters({
  compact,
  reveal,
  options,
  children,
}: {
  compact: boolean;
  reveal: boolean;
  options: Options;
  children: ReactNode;
}) {
  if (!compact) return children;
  return (
    <details open={reveal} className="min-w-0 border-t border-border/60 pt-2">
      <NativeDisclosureSummary className="ui-touch-target cursor-pointer content-center text-sm font-medium">
        {m.search_book_other_filters({}, options)}
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-4 pt-2">{children}</div>
    </details>
  );
}

function CountRange({
  property,
  value,
  onChange,
  options,
}: {
  property: BookCount;
  value: RangeDraft;
  onChange(value: RangeDraft): void;
  options: Options;
}) {
  const id = useId();
  const label = countLabel(property, options);
  return (
    <div
      className="col-span-full grid min-w-0 grid-cols-subgrid items-center gap-y-1"
      data-book-count={property}
      role="group"
      aria-label={label}
    >
      <span className="col-span-full text-sm font-medium wrap-anywhere @min-[21rem]/length:col-span-1">{label}</span>
      {(['lower', 'upper'] as const).map((bound) => {
        const hint = bound === 'lower' ? m.search_book_min({}, options) : m.search_book_max({}, options);
        return (
          <Input
            key={bound}
            className="ui-touch-target min-w-0 px-2 tabular-nums"
            aria-label={label + ' · ' + hint}
            inputMode="numeric"
            autoComplete="off"
            value={value[bound]}
            aria-invalid={value.invalid || undefined}
            aria-describedby={value.invalid ? id : undefined}
            onChange={(event) =>
              onChange({ ...value, [bound]: event.currentTarget.value, removed: false, invalid: false })
            }
          />
        );
      })}
      {(value.lower || value.upper || value.removed === false) && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target size-7"
          aria-label={m.refinement_remove({ value: label }, options)}
          onClick={() => onChange({ lower: '', upper: '', unit: '1', removed: true, invalid: false })}
        >
          <XIcon aria-hidden="true" />
        </Button>
      )}
      {value.invalid && (
        <p id={id} className="col-span-full text-sm text-destructive">
          {m.search_book_invalid_count({}, options)}
        </p>
      )}
    </div>
  );
}

type BookTagCriteriaProps = {
  condition: FilterDocument | undefined;
  lookup: ConditionConceptLookup;
  labels: Labels;
  options: Options;
  onCondition(value: FilterDocument | undefined, names?: Labels): void;
  preventImplicitSubmit(event: KeyboardEvent<HTMLElement>): void;
};

export function BookTagCriteria({
  condition,
  lookup,
  labels,
  options,
  onCondition,
  preventImplicitSubmit,
}: BookTagCriteriaProps) {
  const selection = bookConditions(condition);
  const label = tagLabels(selection.tags, labels, options);

  return (
    <div className="min-w-0 space-y-2">
      <h3 className="text-sm font-medium">{m.search_book_tags({}, options)}</h3>
      <p className="text-xs leading-relaxed text-muted-foreground">{m.search_book_tags_help({}, options)}</p>
      {selection.tags.length > 0 && (
        <ul className="flex min-w-0 flex-wrap gap-1.5">
          {selection.tags.map((tag) => {
            const value = label(tag);
            return (
              <li key={tag.index} className="min-w-0 max-w-full">
                <Button
                  type="button"
                  variant={tag.excluded ? 'outline' : 'secondary'}
                  size="sm"
                  className="ui-touch-target h-auto max-w-full whitespace-normal text-start"
                  aria-label={m.refinement_remove({ value }, options)}
                  onClick={() => onCondition(selection.without(tag.index))}
                >
                  <span className="min-w-0 wrap-anywhere">{value}</span>
                  <XIcon aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <ConditionConceptPicker
        value={{ statement: { property: bookKeywords, in: [] } }}
        disabled={false}
        locale={options.locale}
        lookup={lookup}
        preventImplicitSubmit={preventImplicitSubmit}
        onChange={onCondition}
        onAddTag={(tag) => {
          const selected = new Set(selection.tags.flatMap(({ id, scheme }) => [id, scheme]));
          const next = new Map([...labels].filter(([id]) => selected.has(id)));
          next.set(tag.id, tag.label);
          if (tag.schemeLabel) next.set(tag.scheme, tag.schemeLabel);
          onCondition(selection.add(tag), next);
        }}
      />
    </div>
  );
}

export function BookCriteria({
  counts,
  tags,
  ranges,
  drafts,
  onRange,
  accessHint,
  ...tagProps
}: BookTagCriteriaProps & {
  counts: readonly BookCount[];
  tags: boolean;
  ranges: Record<string, FilterRange> | undefined;
  drafts: RangeDraftState;
  onRange(property: BookCount, value: RangeDraft): void;
  accessHint: boolean;
}) {
  const { options } = tagProps;
  return (
    <section className="min-w-0 space-y-4" data-book-criteria aria-label={m.books_catalogue_title({}, options)}>
      {accessHint && <p className="text-sm text-muted-foreground">{m.search_book_access({}, options)}</p>}
      {counts.length > 0 && (
        <div className="@container/length" role="group" aria-label={m.search_book_counts({}, options)}>
          <div className="grid min-w-0 grid-cols-[repeat(2,minmax(0,1fr))_auto] gap-x-1.5 gap-y-2 @min-[21rem]/length:grid-cols-[minmax(0,0.85fr)_repeat(2,minmax(0,1fr))_auto]">
            <span className="hidden text-sm font-medium wrap-anywhere @min-[21rem]/length:block">
              {m.search_book_counts({}, options)}
            </span>
            <span className="text-center text-sm text-muted-foreground wrap-anywhere">
              {m.search_book_min({}, options)}
            </span>
            <span className="text-center text-sm text-muted-foreground wrap-anywhere">
              {m.search_book_max({}, options)}
            </span>
            {counts.map((property) => {
              const range = ranges?.[property];
              return (
                <CountRange
                  key={property}
                  property={property}
                  options={options}
                  value={
                    drafts.properties[property] ?? {
                      lower: range?.gte?.toString() ?? '',
                      upper: range?.lte?.toString() ?? '',
                      unit: '1',
                      invalid: false,
                    }
                  }
                  onChange={(value) => onRange(property, value)}
                />
              );
            })}
            <p className="col-span-full text-xs leading-relaxed text-muted-foreground">
              {m.search_book_counts_help({}, options)}{' '}
              {counts.includes(bookChapters) && m.search_book_chapters_help({}, options)}
            </p>
          </div>
        </div>
      )}
      {tags && <BookTagCriteria {...tagProps} />}
    </section>
  );
}

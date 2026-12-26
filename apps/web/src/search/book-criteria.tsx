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
import { bookChapters, bookConditions, bookKeywords, type BookCount, type BookTag } from './book-criteria-model';
import type { RangeDraft, RangeDraftState } from './refinement/range-draft';

type Options = { locale: (typeof locales)[number] };

export function countLabel(property: string, options: Options) {
  return property === bookChapters ? m.search_book_chapters({}, options) : m.search_book_words({}, options);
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
    <fieldset className="min-w-0 space-y-1" data-book-count={property}>
      <legend className="w-full text-sm font-medium">
        <span className="flex items-center justify-between gap-2">
          {label}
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
        </span>
      </legend>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        {(['lower', 'upper'] as const).map((bound) => {
          const hint = bound === 'lower' ? m.search_book_min({}, options) : m.search_book_max({}, options);
          return (
            <Input
              key={bound}
              className="ui-touch-target min-w-0"
              aria-label={label + ' · ' + hint}
              placeholder={hint}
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
      </div>
      {value.invalid && (
        <p id={id} className="text-sm text-destructive">
          {m.search_book_invalid_count({}, options)}
        </p>
      )}
    </fieldset>
  );
}

export function BookCriteria({
  counts,
  tags,
  ranges,
  drafts,
  condition,
  lookup,
  labels,
  options,
  onRange,
  onCondition,
  preventImplicitSubmit,
  accessHint,
}: {
  counts: readonly BookCount[];
  tags: boolean;
  ranges: Record<string, FilterRange> | undefined;
  drafts: RangeDraftState;
  condition: FilterDocument | undefined;
  lookup: ConditionConceptLookup;
  labels: Labels;
  options: Options;
  onRange(property: BookCount, value: RangeDraft): void;
  onCondition(value: FilterDocument | undefined, names?: Labels): void;
  preventImplicitSubmit(event: KeyboardEvent<HTMLElement>): void;
  accessHint: boolean;
}) {
  const selection = bookConditions(condition);
  const label = tagLabels(selection.tags, labels, options);

  return (
    <section className="min-w-0 space-y-4" data-book-criteria aria-label={m.books_catalogue_title({}, options)}>
      {accessHint && <p className="text-sm text-muted-foreground">{m.search_book_access({}, options)}</p>}
      {counts.length > 0 && (
        <div className="grid min-w-0 gap-2" role="group" aria-label={m.search_book_counts({}, options)}>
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
          <p className="text-xs leading-relaxed text-muted-foreground">
            {m.search_book_counts_help({}, options)}{' '}
            {counts.includes(bookChapters) && m.search_book_chapters_help({}, options)}
          </p>
        </div>
      )}
      {tags && (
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
      )}
    </section>
  );
}

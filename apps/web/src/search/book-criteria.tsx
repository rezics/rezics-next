import { bookCharacters, bookChapters, type BookCount } from '../subject/book-count-properties';
import { BookCharacterChoices } from '../subject/book-character-choices';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { bookCharacterRange, type BookCharacterBand, type FilterDocument, type FilterRange } from '@rezics/filter';
import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { XIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { locales } from '../paraglide/runtime.js';
import { ResourceDetails } from '../resource-details';
import { IdentifierDetail } from '../resource-identifier';
import { useSubjectLabels, type Labels } from '../subject/public-labels';
import { bookCountNumber } from './book-length';
import type { BookTagDraft } from './book-tag-draft';
import { ConditionConceptPicker } from './condition-concept-picker';
import type { ConditionConceptLookup } from './condition-concept-model';
import { bookConditions, bookKeywords, type BookTag } from './book-criteria-model';
import {
  changeCharacterScale,
  characterBounds,
  inTenThousands,
  normalizeCountDigits,
  type CharacterScale,
  type RangeDraft,
  type RangeDraftState,
} from './refinement/range-draft';

type Options = { locale: (typeof locales)[number] };

function characterUnits(property: BookCount, { locale }: Options) {
  if (property !== bookCharacters) return;
  if (locale === 'zh-Hans')
    return {
      characters: '字',
      wan: '万字',
      abbreviation: '万',
      invalid: '请填 0 或正整数。按万字输入时也可填 1 至 4 位小数，如 120.5。',
      reversed: '最小值超过了最大值。',
      swap: '交换上下限',
    };
  if (locale === 'zh-Hant')
    return {
      characters: '字',
      wan: '萬字',
      abbreviation: '萬',
      invalid: '請填 0 或正整數。以萬字輸入時也可填 1 至 4 位小數，如 120.5。',
      reversed: '最小值超過了最大值。',
      swap: '交換上下限',
    };
}

function countLabel(property: BookCount, options: Options) {
  if (property === bookCharacters) return m.search_book_characters({}, options);
  return property === bookChapters ? m.search_book_chapters({}, options) : m.search_book_words({}, options);
}

function formatBounds(
  lower: string | number | undefined,
  upper: string | number | undefined,
  format: (digits: string) => string,
) {
  if (lower === undefined) return '≤ ' + format(String(upper));
  if (upper === undefined) return '≥ ' + format(String(lower));
  return format(String(lower)) + '–' + format(String(upper));
}

export function countRangeLabel(property: BookCount, range: FilterRange, options: Options, paired: boolean) {
  const units = characterUnits(property, options);
  // Keep one scale across the chip. "1–80万" could be read as a minimum of ten thousand.
  const abbreviated = [range.gte, range.lte].every((bound) => bound === undefined || String(bound).length > 4);
  const bounds = formatBounds(range.gte, range.lte, (digits) => {
    if (!units) return bookCountNumber(property, digits, options.locale);
    return abbreviated ? inTenThousands(digits) + units.abbreviation : BigInt(digits).toLocaleString(options.locale);
  });
  const name = countLabel(property, options);
  const text = name + ' ' + bounds;
  if (!paired) return { text, chip: text };
  // Short names already fit inline. Below 22.5rem the details button needs the second row.
  const stack = !['zh-Hans', 'zh-Hant', 'ja', 'ko'].includes(options.locale);
  return {
    text,
    chip: (
      <>
        <span className={stack ? 'min-[22.5rem]:max-sm:block min-[22.5rem]:max-sm:text-xs' : undefined}>{name}</span>{' '}
        <bdi dir="ltr" className="inline-block max-w-full">
          {bounds}
        </bdi>
      </>
    ),
  };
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
  hidden,
  compact,
  reveal,
  options,
  children,
}: {
  compact: boolean;
  hidden?: boolean;
  reveal: boolean;
  options: Options;
  children: ReactNode;
}) {
  if (!compact) return children;
  return (
    <details hidden={hidden} open={reveal} className="min-w-0 border-t border-border/60 pt-2">
      <NativeDisclosureSummary className="ui-touch-target cursor-pointer content-center text-sm font-medium">
        {m.search_book_other_filters({}, options)}
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-4 pt-2">{children}</div>
    </details>
  );
}

function CountRange({
  property,
  value: draft,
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
  const units = characterUnits(property, options);
  const minimum = useRef<HTMLInputElement>(null);
  // Switching an untouched field only changes its display. Once typed, the shared draft owns the scale.
  const [display, setDisplay] = useState<CharacterScale>('characters');
  const value = units && !draft.characterScale && display === 'wan' ? changeCharacterScale(draft, display) : draft;
  const scale = value.characterScale ?? 'characters';
  const bounds = units && characterBounds(value);
  const wan = units && scale === 'wan';
  const reversed = value.invalid && bounds?.reversed;

  function edit(bound: 'lower' | 'upper', raw: string, composing = false) {
    const text = composing ? raw : normalizeCountDigits(raw);
    if (text === value[bound]) return;
    const next = { ...value, [bound]: text, removed: false, invalid: false };
    if (units) {
      next.characterScale = scale;
      next.removed = !next.lower && !next.upper;
    }
    onChange(next);
  }

  return (
    <div
      className="col-span-full grid min-w-0 grid-cols-subgrid items-center gap-y-1"
      data-book-count={property}
      role="group"
      aria-label={label}
    >
      {units ? (
        <ToggleGroup
          aria-label={label + ' · ' + m.refinement_unit({}, options)}
          variant="outline"
          spacing={0}
          className={`${choiceGroupClass} col-span-full @min-[21rem]/length:col-span-1`}
          value={[scale]}
          onValueChange={([next]) => {
            if (next !== 'characters' && next !== 'wan') return;
            if (!draft.characterScale) setDisplay(next);
            else onChange(changeCharacterScale(value, next));
          }}
        >
          <ToggleGroupItem value="characters" className={choiceItemClass}>
            {units.characters}
          </ToggleGroupItem>
          <ToggleGroupItem value="wan" className={choiceItemClass}>
            {units.wan}
          </ToggleGroupItem>
        </ToggleGroup>
      ) : (
        <span className="col-span-full text-sm font-medium wrap-anywhere @min-[21rem]/length:col-span-1">{label}</span>
      )}
      {(['lower', 'upper'] as const).map((bound) => {
        const hint = bound === 'lower' ? m.search_book_min({}, options) : m.search_book_max({}, options);
        const invalid =
          value.invalid && (!bounds || reversed || (bound === 'lower' ? bounds.invalidLower : bounds.invalidUpper));
        return (
          <Input
            key={bound}
            ref={bound === 'lower' ? minimum : undefined}
            className="ui-touch-target min-w-0 px-2 tabular-nums"
            aria-label={label + ' · ' + hint + (wan ? ' · ' + units.wan : '')}
            inputMode={wan ? 'decimal' : 'numeric'}
            autoComplete="off"
            value={value[bound]}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid || (wan && !value.invalid) ? id : undefined}
            onChange={(event) =>
              edit(
                bound,
                event.currentTarget.value,
                event.nativeEvent instanceof InputEvent && event.nativeEvent.isComposing,
              )
            }
            onCompositionEnd={(event) => edit(bound, event.currentTarget.value)}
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
          onClick={() => onChange({ ...value, lower: '', upper: '', removed: true, invalid: false })}
        >
          <XIcon aria-hidden="true" />
        </Button>
      )}
      {wan && bounds && !value.invalid && (
        <p id={id} className="col-span-full text-xs text-muted-foreground tabular-nums wrap-anywhere">
          {!bounds.invalidLower && !bounds.invalidUpper && !bounds.reversed && (bounds.lower || bounds.upper)
            ? formatBounds(bounds.lower, bounds.upper, (digits) => BigInt(digits).toLocaleString(options.locale))
            : '1 ' + units.wan + ' = 10,000'}{' '}
          {units.characters}
        </p>
      )}
      {value.invalid && (
        <div className="col-span-full flex flex-wrap items-center gap-x-2 text-sm">
          <p id={id} role="alert" className="text-destructive">
            {units ? (reversed ? units.reversed : units.invalid) : m.search_book_invalid_count({}, options)}
          </p>
          {units && reversed && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="ui-touch-target"
              onClick={() => {
                onChange({ ...value, lower: value.upper, upper: value.lower, invalid: false });
                minimum.current?.focus();
              }}
            >
              {units.swap}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

type BookTagCriteriaProps = {
  tagOnly?: boolean;
  tagDraft: BookTagDraft;
  condition: FilterDocument | undefined;
  lookup: ConditionConceptLookup;
  labels: Labels;
  options: Options;
  onCondition(value: FilterDocument | undefined, names?: Labels): void;
  preventImplicitSubmit(event: KeyboardEvent<HTMLElement>): void;
};

export function BookTagCriteria({
  tagOnly = false,
  tagDraft,
  condition,
  lookup,
  labels,
  options,
  onCondition,
  preventImplicitSubmit,
}: BookTagCriteriaProps) {
  const selection = bookConditions(condition);
  const label = tagLabels(selection.tags, labels, options);
  // A revisited filter has no candidate list. Inspect only the names disclosed for this public search.
  const inspectable = lookup.enabled && !lookup.blocked ? selection.tags.filter(({ id }) => labels.has(id)) : [];

  return (
    <div className="min-w-0 space-y-2">
      {!tagOnly && (
        <>
          <h3 className="text-sm font-medium">{m.search_book_tags({}, options)}</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">{m.search_book_tags_help({}, options)}</p>
        </>
      )}
      {!tagOnly && selection.tags.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <ul role="list" className="contents">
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
          {inspectable.length > 0 && (
            <ResourceDetails
              label={m.subject_details({}, options) + ' · ' + m.search_book_tags({}, options)}
              locale={options.locale}
            >
              {inspectable.map((tag) => {
                const title = label(tag);
                return (
                  <section key={tag.index} aria-label={title} className="min-w-0 space-y-2">
                    <h3 className="font-medium wrap-anywhere">{title}</h3>
                    <dl className="min-w-0 space-y-1 text-sm">
                      <IdentifierDetail
                        label={m.bd_names_concept({}, options)}
                        value={tag.id}
                        locale={options.locale}
                      />
                      {labels.has(tag.scheme) && (
                        <IdentifierDetail
                          label={m.condition_concept_scheme({}, options)}
                          value={tag.scheme}
                          locale={options.locale}
                        />
                      )}
                    </dl>
                  </section>
                );
              })}
            </ResourceDetails>
          )}
        </div>
      )}
      <ConditionConceptPicker
        value={{ statement: { property: bookKeywords, in: [] } }}
        disabled={false}
        locale={options.locale}
        lookup={lookup}
        preventImplicitSubmit={preventImplicitSubmit}
        onChange={onCondition}
        tagDraft={{
          ...tagDraft,
          tagOnly,
          matching: selection.matching,
          add(tag) {
            const selected = new Set(selection.tags.flatMap(({ id, scheme }) => [id, scheme]));
            const next = new Map([...labels].filter(([id]) => selected.has(id)));
            next.set(tag.id, tag.label);
            if (tag.schemeLabel) next.set(tag.scheme, tag.schemeLabel);
            onCondition(selection.add(tag), next);
          },
        }}
      />
    </div>
  );
}

export function BookCriteria({
  counts,
  lengths,
  choices,
  tags,
  ranges,
  drafts,
  onRange,
  accessHint,
  ...tagProps
}: BookTagCriteriaProps & {
  counts: readonly BookCount[];
  choices?: ReactNode;
  lengths?:
    | {
        selected: BookCharacterBand[];
        custom: boolean;
        onChange(next: BookCharacterBand[]): void;
      }
    | undefined;
  tags: boolean;
  ranges: Record<string, FilterRange> | undefined;
  drafts: RangeDraftState;
  onRange(property: BookCount, value: RangeDraft): void;
  accessHint: boolean;
}) {
  const { options, tagOnly } = tagProps;
  const precise = useRef<HTMLDetailsElement>(null);
  const grouped = !!lengths && tags && accessHint && counts.length > 0;
  const multiple = lengths && lengths.selected.length > 1;
  const single = lengths?.selected.length === 1 ? bookCharacterRange(lengths.selected[0]!) : undefined;
  const reveal =
    !!lengths?.custom ||
    (grouped && (tagProps.tagDraft.active || !!bookConditions(tagProps.condition).tags.length)) ||
    counts.some((property) => {
      const input = drafts.properties[property];
      if (input && (!input.removed || input.invalid)) return true;
      if (property === bookCharacters && lengths) return false;
      return !input && !!ranges?.[property];
    });
  // Removing the last digit is part of editing a bound. Never close the focused input on that render.
  useLayoutEffect(() => {
    if (reveal && precise.current) precise.current.open = true;
  }, [reveal]);
  const visibleCounts = multiple ? counts.filter((key) => key !== bookCharacters) : counts;
  const columns =
    counts.includes(bookCharacters) && characterUnits(bookCharacters, options)
      ? '@min-[21rem]/length:grid-cols-[6.25rem_repeat(2,minmax(0,1fr))_auto]'
      : '@min-[21rem]/length:grid-cols-[minmax(0,0.85fr)_repeat(2,minmax(0,1fr))_auto]';
  const fields = (
    <>
      {multiple && (
        <Button
          type="button"
          className="ui-touch-target h-auto max-w-full whitespace-normal"
          variant="outline"
          onClick={() => {
            lengths.onChange([]);
            requestAnimationFrame(() => precise.current?.querySelector('input')?.focus());
          }}
        >
          {m.search_book_range_replace({}, options)}
        </Button>
      )}
      {visibleCounts.length > 0 && (
        <div className="@container/length" role="group" aria-label={m.search_book_counts({}, options)}>
          <div className={`grid min-w-0 grid-cols-[repeat(2,minmax(0,1fr))_auto] gap-x-1.5 gap-y-2 ${columns}`}>
            <span className="hidden text-sm font-medium wrap-anywhere @min-[21rem]/length:block">
              {m.search_book_counts({}, options)}
            </span>
            <span className="text-center text-sm text-muted-foreground wrap-anywhere">
              {m.search_book_min({}, options)}
            </span>
            <span className="text-center text-sm text-muted-foreground wrap-anywhere">
              {m.search_book_max({}, options)}
            </span>
            {visibleCounts.map((property) => {
              const fromChoice =
                property === bookCharacters &&
                single &&
                !lengths?.custom &&
                (!drafts.properties[property] || drafts.properties[property]?.removed);
              const range = fromChoice ? single : ranges?.[property];
              return (
                <CountRange
                  key={property}
                  property={property}
                  options={options}
                  value={
                    (!fromChoice ? drafts.properties[property] : undefined) ?? {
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
    </>
  );
  return (
    <section className="min-w-0 space-y-3" data-book-criteria aria-label={m.books_catalogue_title({}, options)}>
      <div hidden={tagOnly} className="min-w-0 space-y-3">
        {lengths &&
          (lengths.custom ? (
            <Button
              type="button"
              variant="outline"
              className="ui-touch-target h-auto max-w-full whitespace-normal"
              onClick={() => lengths.onChange([])}
            >
              {m.search_book_range_presets({}, options)}
            </Button>
          ) : (
            <BookCharacterChoices locale={options.locale} {...lengths} />
          ))}
        {choices}
      </div>
      {counts.length > 0 && (
        <details ref={precise} hidden={tagOnly && !grouped} className="min-w-0">
          <NativeDisclosureSummary
            hidden={tagOnly}
            className="ui-touch-target cursor-pointer content-center text-sm font-medium"
          >
            {grouped ? m.search_book_advanced_choices({}, options) : m.search_book_precision({}, options)}
          </NativeDisclosureSummary>
          <div hidden={tagOnly} className="space-y-2 pt-1">
            {accessHint && (grouped || !tags) && (
              <p className="text-xs text-muted-foreground">
                {lengths ? m.search_book_range_access({}, options) : m.search_book_access({}, options)}
              </p>
            )}
            {fields}
          </div>
          {grouped && <BookTagCriteria {...tagProps} />}
        </details>
      )}
      {tags && !grouped && (
        <>
          {accessHint && !tagOnly && (
            <p className="text-xs text-muted-foreground">{m.search_book_access({}, options)}</p>
          )}
          <BookTagCriteria {...tagProps} />
        </>
      )}
    </section>
  );
}

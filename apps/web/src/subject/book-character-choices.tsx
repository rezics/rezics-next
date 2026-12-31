import { BOOK_CHARACTER_BANDS, bookCharacterRange, type BookCharacterBand } from '@rezics/filter';
import { FilterGroup, FilterLink, FilterOption } from '@rezics/ui/filter-panel';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

export function bookCharacterBandLabel(band: BookCharacterBand, locale: Locale) {
  const { gte, lte } = bookCharacterRange(band);
  const number = new Intl.NumberFormat(locale, { notation: 'compact' });
  const start = Number(gte);
  const end = Number(lte) + 1;
  if (gte === undefined) return '<' + number.format(end);
  if (lte === undefined) return number.format(start) + '+';
  if (locale === 'zh-Hans' || locale === 'zh-Hant' || locale === 'ja' || locale === 'ko')
    return start / 10_000 + '–' + number.format(end);
  return number.format(start) + '–' + number.format(end);
}

type Props = {
  locale: Locale;
  selected: readonly BookCharacterBand[];
  children?: ReactNode;
  custom?: boolean;
  compact?: boolean;
} & ({ hrefFor(next: BookCharacterBand[]): string | undefined } | { onChange(next: BookCharacterBand[]): void });

/** A Zone link changes one list immediately. Search buttons edit the same draft as the precise bounds. */
export function BookCharacterChoices(props: Props) {
  const { selected, locale } = props;
  const options = { locale };
  const label = m.search_book_characters({}, options);
  function choice(band?: BookCharacterBand) {
    const name = band ? bookCharacterBandLabel(band, locale) : m.search_book_band_any({}, options);
    const active = band ? selected.includes(band) : !selected.length && !props.custom;
    const next = band
      ? BOOK_CHARACTER_BANDS.filter((value) => (value === band ? !active : selected.includes(value)))
      : [];
    const content = <bdi dir="ltr">{name}</bdi>;
    const key = band ?? 'any';
    if ('hrefFor' in props) {
      const href = props.hrefFor(next);
      return (
        <FilterLink
          selected={active}
          unrestricted={!band}
          key={key}
          href={href}
          aria-disabled={!href || undefined}
          aria-label={band && active ? m.refinement_remove({ value: name }, options) : undefined}
          className="tabular-nums"
        >
          {content}
        </FilterLink>
      );
    }
    return (
      <FilterOption
        key={key}
        selected={active}
        unrestricted={!band}
        className="tabular-nums"
        onClick={() => props.onChange(next)}
      >
        {content}
      </FilterOption>
    );
  }
  return (
    <FilterGroup label={label}>
      {choice()}
      {BOOK_CHARACTER_BANDS.map((band) => choice(band))}
      {props.children}
      {!props.compact && (
        <span className="basis-full text-xs text-muted-foreground">{m.search_book_band_help({}, options)}</span>
      )}
    </FilterGroup>
  );
}

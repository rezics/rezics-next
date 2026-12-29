import { BOOK_CHARACTER_BANDS, bookCharacterRange, type BookCharacterBand } from '@rezics/filter';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Check } from 'lucide-react';
import { useId, type ReactNode } from 'react';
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
} & (
  | { hrefFor(next: BookCharacterBand[]): string | undefined }
  | { onChange(next: BookCharacterBand[]): void; custom?: boolean }
);

/** A Zone link changes one list immediately. Search buttons edit the same draft as the precise bounds. */
export function BookCharacterChoices(props: Props) {
  const { selected, locale } = props;
  const options = { locale };
  const label = m.search_book_characters({}, options);
  const help = useId();
  function choice(band?: BookCharacterBand) {
    const name = band ? bookCharacterBandLabel(band, locale) : m.search_book_band_any({}, options);
    const active = band ? selected.includes(band) : !selected.length && !('custom' in props && props.custom);
    const next = band
      ? BOOK_CHARACTER_BANDS.filter((value) => (value === band ? !active : selected.includes(value)))
      : [];
    const content = (
      <>
        {active && band && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
        <bdi dir="ltr">{name}</bdi>
      </>
    );
    const appearance = {
      variant: active ? 'default' : 'secondary',
      size: 'sm',
      className: 'ui-control-sm min-w-0 max-w-full gap-1 tabular-nums',
    } as const;
    const key = band ?? 'any';
    if ('hrefFor' in props) {
      const href = props.hrefFor(next);
      return (
        <a
          key={key}
          href={href}
          aria-current={active ? 'true' : undefined}
          aria-disabled={!href || undefined}
          aria-label={band && active ? m.refinement_remove({ value: name }, options) : undefined}
          className={buttonVariants(appearance)}
        >
          {content}
        </a>
      );
    }
    return (
      <Button key={key} type="button" {...appearance} aria-pressed={active} onClick={() => props.onChange(next)}>
        {content}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={label} aria-describedby={help} className="min-w-0 space-y-1.5 py-1">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span id={help} className="text-xs text-muted-foreground">
          {m.search_book_band_help({}, options)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {choice()}
        {BOOK_CHARACTER_BANDS.map((band) => choice(band))}
        {props.children}
      </div>
    </div>
  );
}

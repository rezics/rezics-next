import type { PageFilter } from '@rezics/composition';
import { BOOK_CHARACTER_BANDS, bookCharacterRange, type BookCharacterBand } from '@rezics/filter';
import { FilterChip, FilterPanel } from '@rezics/ui/filter-panel';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ZoneDrawer } from '../shell/zone-panels';
import { BookCharacterChoices, bookCharacterBandLabel } from '../subject/book-character-choices';
import { bookCharacterHref, type ZoneVisit } from './visit';

type Props = {
  visit: ZoneVisit;
  node: string;
  title: string;
  filter: PageFilter;
  locale: Locale;
  bands: BookCharacterBand[];
  limited: boolean;
};

function ExactCounts({ bands, locale }: Pick<Props, 'bands' | 'locale'>) {
  if (!bands.length) return null;
  const format = new Intl.NumberFormat(locale);
  const ranges = bands.map((band) => {
    const { gte, lte } = bookCharacterRange(band);
    if (gte === undefined) return '≤ ' + format.format(Number(lte));
    if (lte === undefined) return '≥ ' + format.format(Number(gte));
    return format.format(Number(gte)) + '–' + format.format(Number(lte));
  });
  return (
    <bdi className="text-sm text-muted-foreground tabular-nums">
      {new Intl.ListFormat(locale, { type: 'disjunction' }).format(ranges)}
    </bdi>
  );
}

export function ZoneBookCharacters({ visit, node, title, filter, locale, bands, limited }: Props) {
  const phone = useIsMobile();
  const [draft, setDraft] = useState(bands);
  const hrefFor = (next: BookCharacterBand[]) => bookCharacterHref(visit, node, filter, next);
  const options = { locale };
  const limit = (
    <p className="text-sm" role="status">
      {m.zone_book_choice_limit({}, options)}
    </p>
  );
  if (!phone) {
    const extra = BOOK_CHARACTER_BANDS.find((band) => !bands.includes(band));
    return (
      <FilterPanel placement="top">
        <BookCharacterChoices locale={locale} selected={bands} hrefFor={hrefFor}>
          <ExactCounts bands={bands} locale={locale} />
          {(limited || (extra && !hrefFor([...bands, extra]))) && limit}
        </BookCharacterChoices>
      </FilterPanel>
    );
  }
  const changed = draft.join() !== bands.join();
  const apply = hrefFor(draft);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 py-1">
      {limited && limit}
      <ZoneDrawer
        side="right"
        label={m.bd_scope_controls({ title }, options)}
        trigger={
          <Button variant="outline" className="ui-touch-target rounded-md">
            <SlidersHorizontal aria-hidden />
            {m.search_book_characters({}, options)}
            {changed && <span className="text-xs text-muted-foreground">{m.zone_words_draft({}, options)}</span>}
          </Button>
        }
      >
        {(close) => (
          <div className="space-y-4 py-4">
            <FilterPanel placement="stack">
              <BookCharacterChoices locale={locale} selected={draft} onChange={setDraft}>
                <ExactCounts bands={draft} locale={locale} />
              </BookCharacterChoices>
            </FilterPanel>
            {!apply && limit}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {changed && (
                <Button variant="ghost" onClick={() => setDraft(bands)}>
                  {m.search_filter_revert_action({}, options)}
                </Button>
              )}
              {changed && apply ? (
                <a href={apply} className={buttonVariants({ className: 'ui-touch-target' })} onClick={() => close()}>
                  {m.collection_filter_apply({}, options)}
                </a>
              ) : (
                <Button disabled className="ui-touch-target">
                  {m.collection_filter_apply({}, options)}
                </Button>
              )}
            </div>
          </div>
        )}
      </ZoneDrawer>
      {bands.map((band) => {
        const value = bookCharacterBandLabel(band, locale);
        const href = hrefFor(bands.filter((choice) => choice !== band));
        if (!href)
          return (
            <bdi key={band} dir="ltr" className="text-sm">
              {value}
            </bdi>
          );
        return (
          <FilterChip key={band} href={href} aria-label={m.refinement_remove({ value }, options)}>
            <bdi dir="ltr">{value}</bdi>
          </FilterChip>
        );
      })}
    </div>
  );
}

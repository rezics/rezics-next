import { CoverCreditLine, type CoverSummary } from '@rezics/ui/cover';
import { useId, type ReactNode } from 'react';
import { coverSource } from '../media/summary';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

type ImageSource = Pick<CoverSummary, 'credit' | 'withheld'> | null | undefined;

export function CoverCredit({
  cover,
  locale,
  full,
  label,
}: {
  cover: ImageSource;
  locale: string;
  full?: boolean;
  label?: string;
}) {
  if (cover?.withheld || !cover?.credit) return null;
  const options = { locale: locale as Locale };
  return (
    <CoverCreditLine
      credit={cover.credit}
      label={label ?? m.subject_cover_credit({}, options)}
      via={m.subject_cover_via({}, options)}
      full={!!full}
    />
  );
}

/** A destination without a bibliography can still identify the images used on the page. */
export function ImageSources({ children, locale }: { children: ReactNode; locale: string }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-2 border-t border-border/60 pt-5">
      <h2 id={heading} className="text-sm font-medium">
        {m.subject_sources({}, { locale: locale as Locale })}
      </h2>
      {children}
    </section>
  );
}

export function CoverSources({ cover, locale }: { cover: CoverSummary | null | undefined; locale: string }) {
  if (!coverSource(cover)) return null;
  return (
    <ImageSources locale={locale}>
      <CoverCredit cover={cover} locale={locale} />
    </ImageSources>
  );
}

import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { FactRow, FactRows, FactValue } from '../pages/fact-rows';
import { fieldLabel, type PageLink } from '../pages/shared';
import type { ProfileField } from './music-reader';

export function ScreenDetailDestination({
  href,
  label,
  locale,
  link: Link,
}: {
  href: string;
  label: string;
  locale: string;
  link: PageLink;
}) {
  return (
    <Link
      href={href}
      className="ui-touch-target inline-flex min-w-0 max-w-full items-center gap-1 rounded-sm text-sm font-medium text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      {m.disclosure_more({}, { locale: locale as never })}
      <span className="sr-only"> {label}</span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
    </Link>
  );
}

export function ScreenFactRows({
  fields,
  locale,
  slot,
}: {
  fields: Array<{ field: ProfileField; value: ReactNode; href?: string | undefined }>;
  locale: string;
  slot: string;
}) {
  if (!fields.length) return null;
  return (
    <FactRows data-slot={slot}>
      {fields.map(({ field, value, href }) => {
        const label = fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, locale);
        return (
          <FactRow
            key={field.property}
            data-screen-field={field.property}
            className="grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]"
            label={label.text}
            labelLang={label.lang}
            href={href}
            linkLabel={href ? m.subject_view_all({ label: label.text }, { locale: locale as never }) : undefined}
          >
            <FactValue>{value}</FactValue>
          </FactRow>
        );
      })}
    </FactRows>
  );
}

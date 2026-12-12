import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { timePresentation } from '../../subject/reader';
import { FactRow, FactRows, FactValue } from '../pages/fact-rows';
import { bestRank, fieldLabel, spoilerLevel, type PageLink, type Stmt } from '../pages/shared';
import type { ProfileField } from './music-reader';

/** Compact Screen identity uses only the one best-rank, unambiguous year already admitted on the page. */
export function screenPublicationYear(
  subject: SubjectRead['subject'],
  release: Pick<Release, 'types' | 'properties'> | undefined,
  locale: string,
): number | undefined {
  for (const property of ['schema:datePublished', 'schema:startDate']) {
    if (
      !release?.types[subject.type]?.properties.includes(property) ||
      release.properties[property]?.datatype !== 'time'
    )
      continue;
    const statements: Stmt[] = subject.statements[property] ?? [];
    const selected = bestRank(
      statements.filter(
        (statement) =>
          statement.property.id === property &&
          statement.property.data_type === 'time' &&
          spoilerLevel(statement) === 0,
      ),
    );
    if (!selected.length) continue;
    const years = selected.map((statement) => {
      const time = timePresentation(statement.value, locale);
      const year = time.state === 'supported' ? time.structuredDate?.match(/^([0-9]{4})(?:-|$)/)?.[1] : undefined;
      return year ? Number(year) : undefined;
    });
    const year = years[0];
    return year !== undefined && years.every((value) => value === year) ? year : undefined;
  }
}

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
      className="inline-flex ui-touch-target min-h-9 shrink-0 items-center justify-center gap-1 rounded-sm px-2 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span>{m.subject_view_all({ label }, { locale: locale as never })}</span>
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
            className="grid-cols-[minmax(0,2fr)_minmax(0,3fr)] pe-7 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]"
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

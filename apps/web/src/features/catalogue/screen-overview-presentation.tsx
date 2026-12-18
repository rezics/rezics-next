import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { timePresentation } from '../../subject/reader';
import { quantityPresentation } from '../../subject/quantity-presentation';
import { FactRow, FactRows, FactValue } from '../pages/fact-rows';
import { bestRank, fieldLabel, isRecord, spoilerLevel, type PageLink, type Stmt } from '../pages/shared';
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

/** Keep bounded or fractional quantities in the native value reader. */
export function screenQuantity(statement: Stmt, locale: string) {
  if (statement.property.data_type !== 'quantity' || statement.value.type !== 'value') return;
  const content = statement.value.content;
  if (!isRecord(content)) return;
  const quantity = quantityPresentation(content, {}, locale);
  if (!quantity || !/^\+\d+$/u.test(quantity.numbers)) return;
  const amount = Number(quantity.numbers);
  if (!Number.isSafeInteger(amount)) return;
  if (statement.property.id === 'schema:numberOfEpisodes' && quantity.unitLabel === '')
    return new Intl.NumberFormat(locale).format(amount);
  if (statement.property.id !== 'schema:duration') return;
  const seconds =
    content.unit === 'http://www.wikidata.org/entity/Q11574'
      ? amount
      : content.unit === 'http://www.wikidata.org/entity/Q7727'
        ? amount * 60
        : undefined;
  if (!seconds || !Number.isSafeInteger(seconds)) return;
  const units = [
    ['hour', Math.floor(seconds / 3600)],
    ['minute', Math.floor((seconds % 3600) / 60)],
    ['second', seconds % 60],
  ] as const;
  return units
    .filter(([, value]) => value > 0)
    .map(([unit, value]) => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(value))
    .join(' ');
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

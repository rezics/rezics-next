import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { timePresentation } from '../../subject/reader';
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
  iconOnly,
}: {
  href: string;
  label: string;
  locale: string;
  link: PageLink;
  iconOnly?: boolean;
}) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-sm px-2 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className={iconOnly ? 'sr-only' : undefined}>
        {m.subject_view_all({ label }, { locale: locale as never })}
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
    </Link>
  );
}

export function ScreenFactRows({
  fields,
  locale,
  link,
  slot,
}: {
  fields: Array<{ field: ProfileField; value: ReactNode; href?: string | undefined }>;
  locale: string;
  link: PageLink;
  slot: string;
}) {
  if (!fields.length) return null;
  return (
    <dl data-slot={slot} className="min-w-0 divide-y divide-border rounded-lg border border-border">
      {fields.map(({ field, value, href }) => {
        const label = fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, locale);
        return (
          <div
            key={field.property}
            data-screen-field={field.property}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,5fr)_auto] sm:gap-x-5"
          >
            <dt lang={label.lang} className="col-start-1 min-w-0 text-sm font-semibold wrap-anywhere">
              {label.text}
            </dt>
            <dd className="col-start-1 row-start-2 min-w-0 text-sm wrap-anywhere sm:col-start-2 sm:row-start-1">
              {value}
            </dd>
            {href ? (
              <div className="col-start-2 row-span-2 row-start-1 self-center sm:col-start-3 sm:row-span-1">
                <ScreenDetailDestination href={href} label={label.text} locale={locale} link={link} iconOnly />
              </div>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

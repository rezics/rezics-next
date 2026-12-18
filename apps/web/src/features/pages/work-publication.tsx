import { MetaLine } from '@rezics/ui/meta-line';
import { createContext, useContext, useMemo, type ReactElement, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Reader } from '../../subject/reader';
import { formatCount } from '../count';
import { OverviewContext } from './overview-context';
import type { SubjectPageData } from './page-model';
import { ReadingDate } from './reading-date';
import { SeriesMembershipContext, SeriesMembershipProvider } from './series-membership';
import { pageText, type Related, type Subject } from './shared';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata';
import { publicPublicationStatements } from './subject-metadata';
import { wholeWorkQuantity, workQuantity } from './work-quantity';

export function WorkPublication({
  parts,
  dateLabel,
  published,
  slot = 'work-publication',
}: {
  parts: ReactNode[] | ReactElement;
  dateLabel: string;
  published: ReactNode;
  slot?: string;
}) {
  const line = Array.isArray(parts)
    ? parts.length > 0 && (
        <p>
          <MetaLine items={parts} />
        </p>
      )
    : parts;
  if (!line && !published) return null;
  return (
    <div data-slot={slot} className="space-y-1 text-sm leading-relaxed wrap-anywhere text-muted-foreground">
      {line}
      {published && (
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span>{dateLabel}</span>
          {published}
        </div>
      )}
    </div>
  );
}

const publicationLabels = {
  'schema:BookSeries': m.book_overview_first_published,
  'wd:Q7725310': m.book_overview_first_published,
  'schema:ComicSeries': m.book_overview_first_published,
  'schema:PublicationVolume': m.book_overview_published,
  'schema:TVSeries': m.work_overview_first_aired,
  'schema:TVSeason': m.work_overview_first_aired,
  'schema:Episode': m.work_overview_first_aired,
  'schema:Movie': m.work_overview_first_released,
  'wd:Q20631656': m.work_overview_released,
  'wd:Q209163': m.work_overview_first_released,
  'schema:MusicAlbum': m.work_overview_first_released,
  'schema:MusicRecording': m.work_overview_first_released,
  'schema:MusicRelease': m.work_overview_released,
};

export function isPublicationWork(type: string): type is keyof typeof publicationLabels {
  return Object.hasOwn(publicationLabels, type);
}

type PublicationSource = {
  page: SubjectPageData;
  subject: Subject | undefined;
  related?: Related | undefined;
  reader: Reader;
  locale: string;
};

/** Select a single visible best-rank claim per scalar. Other values stay in their native fact readers. */
function workPublication({ page, subject, related, reader, locale }: PublicationSource) {
  if (!subject || page.subject !== subject.id) return;
  const { type } = subject;
  if (!isPublicationWork(type)) return;
  const definitions = subjectCatalogueTagDefinitions(subject, page.catalogue);
  if (!definitions?.types[type]) return;
  const o = { locale: locale as never };
  const statements = new Set<string>();
  const fact = (property: string, datatype: string) => {
    if (
      !definitions.types[type]?.properties.includes(property) ||
      definitions.properties[property]?.datatype !== datatype
    )
      return;
    const selected = publicPublicationStatements(subject, property, reader, locale);
    const value = selected[0];
    if (
      selected.length === 1 &&
      value?.property.id === property &&
      value.property.data_type === datatype &&
      value.value.type === 'value' &&
      subject.statements[property]?.find((statement) => statement.id === value.id)?.rezics?.release === subject.release
    )
      return value;
  };

  const parts: ReactNode[] = [];
  const duration = fact('schema:duration', 'quantity');
  const runtime = duration && workQuantity(duration, locale);
  if (duration && runtime) {
    parts.push(runtime);
    statements.add(duration.id);
  }
  const manga = type === 'schema:ComicSeries';
  const count = manga ? fact('wdt:P2635', 'quantity') : fact('schema:numberOfEpisodes', 'quantity');
  if (count) {
    const quantity = wholeWorkQuantity(count, locale);
    const unit = manga ? 'http://www.wikidata.org/entity/Q1980247' : '1';
    if (quantity && quantity.unit === unit) {
      const [one, many] = manga
        ? ([m.work_overview_chapter, m.work_overview_chapters] as const)
        : ([m.work_overview_episode, m.work_overview_episodes] as const);
      const label = quantity.amount === 1 ? one : many;
      parts.push(label({ count: new Intl.NumberFormat(locale).format(quantity.amount) }, o));
      statements.add(count.id);
    }
  }

  const form = fact('wdt:P7937', 'wikibase-item');
  const target = form?.value.content;
  const name =
    related && typeof target === 'string' && Object.hasOwn(related, target)
      ? pageText(related[target]?.labels, locale)
      : undefined;
  if (form && name?.text) statements.add(form.id);

  const broadcast = type === 'schema:TVSeries' || type === 'schema:TVSeason';
  const start = fact('schema:startDate', 'time');
  const first = (broadcast && start) || fact('schema:datePublished', 'time') || start;
  const end = broadcast && start ? fact('schema:endDate', 'time') : undefined;
  if (first) statements.add(first.id);
  if (end) statements.add(end.id);
  const dateLabel = end ? m.work_overview_aired : publicationLabels[type];
  return {
    subject,
    locale,
    statements,
    parts,
    form: form && name?.text ? { statement: form, name } : undefined,
    dateLabel: dateLabel({}, o),
    published: first && (
      <span>
        <ReadingDate value={first.value} locale={locale} />
        {end && (
          <>
            {' '}
            – <ReadingDate value={end.value} locale={locale} />
          </>
        )}
      </span>
    ),
  };
}

const PublicationContext = createContext<ReturnType<typeof workPublication>>(undefined);

export function WorkPublicationProvider({ children, ...source }: PublicationSource & { children: ReactNode }) {
  const { page, subject, related, reader, locale } = source;
  const value = useMemo(
    () => workPublication({ page, subject, related, reader, locale }),
    [page, subject, related, reader, locale],
  );
  return (
    <PublicationContext.Provider value={value}>
      {value?.subject.type === 'schema:BookSeries' || value?.subject.type === 'wd:Q7725310' ? (
        <SeriesMembershipProvider page={page} reader={reader} locale={locale}>
          {children}
        </SeriesMembershipProvider>
      ) : (
        children
      )}
    </PublicationContext.Provider>
  );
}

/** A refreshed or standalone reader still owns its complete projection. */
export function useWorkPublicationStatements(subject: Subject | null | undefined) {
  const current = useContext(PublicationContext);
  if (!current || !subject) return;
  const lead = current.subject;
  if (
    lead.id === subject.id &&
    lead.context === subject.context &&
    lead.release === subject.release &&
    lead.revision === subject.revision
  )
    return current.statements;
}

export function SubjectWorkPublication({ typeLabel }: { typeLabel: string | undefined }) {
  const publication = useContext(PublicationContext);
  const membership = useContext(SeriesMembershipContext);
  const overview = useContext(OverviewContext);
  if (!publication) return null;
  const { form, locale, subject, dateLabel, published } = publication;
  const parts = [...publication.parts];
  const count = membership?.state === 'ready' && !membership.withheld ? membership.native.count : undefined;
  if (count && Number.isSafeInteger(count.value) && count.value > 0) {
    const label = count.relation === 'exact' && count.value === 1 ? m.work_overview_work : m.work_overview_works;
    parts.push(label({ count: formatCount(count, locale) }, { locale: locale as never }));
  }
  if (form) {
    parts.push(
      overview?.renderCandidateValue?.(form.statement, subject.id) ?? (
        <span lang={form.name.lang}>{form.name.text}</span>
      ),
    );
  } else if (typeLabel) parts.push(typeLabel);
  return <WorkPublication parts={parts} dateLabel={dateLabel} published={published} />;
}

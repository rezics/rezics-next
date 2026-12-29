import { CoverCard } from '@rezics/ui/cover-card';
import { MetaLine } from '@rezics/ui/meta-line';
import { useRouter } from '@tanstack/react-router';
import { useContext, useId, type MouseEvent } from 'react';
import { canReturnToSeries } from '../../../search/search-window/result-return';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { qualifiedNotes } from '../../../subject/qualified-relations';
import type { Reader } from '../../../subject/reader';
import { OverviewHeading, OverviewSectionCount, sectionClass } from '../../pages/overview-section';
import { WorkShelf, workDescription } from '../../pages/work-shelf';
import type { SubjectPageData } from '../../pages/page-model';
import { pageText, type PageLink } from '../../pages/shared';
import { SeriesMembershipContext } from '../../pages/series-membership';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { subjectBody } from '../../pages/subject-read';
import { literaryFocusId } from '../literary-visit/navigation';
import { literaryGrain, type LiteraryRow } from './model';
import { literaryAddress, literaryDestination } from './navigation';
import { useRelatedBookOpen } from './related-visit';
import { LiteraryStatus } from './sections';

/** Reuse the Series entry so the next Back reaches its original Search result. */
export function useSeriesReturn() {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      !router ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const href = event.currentTarget.getAttribute('href');
    if (!href || !canReturnToSeries(router, href)) return;
    event.preventDefault();
    router.history.back();
  };
}

/** The series preview reuses the current inverse membership page. Contents owns chapter traversal. */
export function LiterarySeriesPreview({
  page,
  locale,
  reader,
  link: Link,
  returnTo,
}: {
  page: SubjectPageData;
  locale: string;
  reader: Reader;
  link: PageLink;
  returnTo?: string | undefined;
}) {
  const headingId = useId();
  const open = useRelatedBookOpen(page.requestedReader, 'series-overview');
  const catalogue = page.catalogue;
  const membership = useContext(SeriesMembershipContext);
  if (!membership || !catalogue?.definitions) return null;
  const root = subjectBody(page)?.subject;
  if (!root || root.type !== catalogue.type || literaryGrain(root.type, catalogue.definitions) !== 'series')
    return null;
  const { rows, state, withheld, native } = membership;
  if (state === 'empty' || state === 'withheld') return null;
  const o = { locale: locale as never };
  const realm = subjectPageRealm(page);
  const address = { id: root.id, label: pageText(root.labels, locale).text, context: page.context, realm, locale };
  const focusFor = (row: LiteraryRow) => `series:${native.node}:${row.statement.id}:${row.id}`;
  const title =
    rows.length && rows.every((row) => literaryGrain(row.type, catalogue.definitions) === 'work')
      ? m.book_contents_published_volumes({}, o)
      : m.subject_works({}, o);
  const heading = (
    <OverviewHeading
      headingId={headingId}
      title={title}
      count={!withheld && state === 'ready' && <OverviewSectionCount count={native.count} locale={locale} />}
      link={Link}
      href={
        page.views?.includes('contents')
          ? withSubjectVisitReturn(literaryAddress({ ...address, view: 'contents' }), returnTo ?? '', locale)
          : undefined
      }
    />
  );
  const list = (
    <WorkShelf
      key={membership.key}
      locale={locale}
      label={[title, address.label].filter(Boolean).join(' · ')}
      heading={state === 'ready' ? heading : undefined}
    >
      {rows.map((row) => {
        const name = row.label.text || m.subject_value_unlabelled({}, o);
        const notes = qualifiedNotes(row.statement, row.related, locale);
        const focus = focusFor(row);
        const back = literaryAddress({ ...address, view: 'overview', focus });
        return (
          <div key={row.key} role="listitem" id={literaryFocusId(focus)} className="min-w-0 scroll-my-24">
            <CoverCard
              link={Link}
              href={literaryDestination(row.id, name, locale, back, realm, page.context)}
              onClick={(event) =>
                open(event, literaryGrain(row.type, catalogue.definitions) === 'work' ? back : undefined)
              }
              title={name}
              {...(row.label.lang ? { titleLang: row.label.lang } : {})}
              cover={{
                subject: { id: row.id, title: name, types: [row.type] },
                cover: row.cover ?? null,
                suitability: reader.suitability,
                src: coverSrc,
                decorative: true,
              }}
              secondary={
                <>
                  {notes.length > 0 && <MetaLine items={notes.map((note) => note.text)} />}
                  {workDescription(row.description, name)}
                </>
              }
            />
          </div>
        );
      })}
    </WorkShelf>
  );
  return (
    <section data-slot="literary-series-preview" className={sectionClass} aria-labelledby={headingId}>
      {state !== 'ready' && heading}
      {state !== 'ready' && <LiteraryStatus state={state} locale={locale} />}
      {rows.length > 0 && list}
    </section>
  );
}

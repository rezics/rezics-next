import { CoverCard, CoverPreview } from '@rezics/ui/cover-card';
import { ChevronRight } from 'lucide-react';
import { useContext, useId } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { qualifiedNotes } from '../../../subject/qualified-relations';
import type { Reader } from '../../../subject/reader';
import { OverviewSection, OverviewSectionCount } from '../../pages/overview-section';
import type { SubjectPageData } from '../../pages/page-model';
import { pageText, type PageLink } from '../../pages/shared';
import { SeriesMembershipContext } from '../../pages/series-membership';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { subjectBody } from '../../pages/subject-read';
import { literaryGrain } from './model';
import { literaryAddress, literaryDestination } from './navigation';
import { LiteraryStatus } from './sections';

/** The series preview reuses the current inverse membership page. Contents owns chapter traversal. */
export function LiterarySeriesPreview({
  page,
  locale,
  reader,
  link: Link,
}: {
  page: SubjectPageData;
  locale: string;
  reader: Reader;
  link: PageLink;
}) {
  const headingId = useId();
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
  const back = literaryAddress({ ...address, view: 'overview' });
  const title =
    rows.length && rows.every((row) => literaryGrain(row.type, catalogue.definitions) === 'work')
      ? m.book_contents_published_volumes({}, o)
      : m.subject_works({}, o);
  return (
    <OverviewSection
      data-slot="literary-series-preview"
      headingId={headingId}
      title={title}
      count={!withheld && state === 'ready' && <OverviewSectionCount count={native.count} locale={locale} />}
      action={
        page.views?.includes('contents') && (
          <Link
            href={literaryAddress({ ...address, view: 'contents' })}
            className="ui-touch-target inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.subject_contents({}, o)}
            <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
          </Link>
        )
      }
    >
      {state !== 'ready' && <LiteraryStatus state={state} locale={locale} />}
      {rows.length > 0 && (
        <SubjectListPreview
          key={membership.key}
          locale={locale}
          label={title}
          count={rows.length}
          limit={5}
          fullHref={undefined}
        >
          {(visible) => (
            <CoverPreview ratio="2:3" label={title}>
              {rows.slice(0, visible).map((row) => {
                const name = row.label.text || m.subject_value_unlabelled({}, o);
                const notes = qualifiedNotes(row.statement, row.related, locale);
                return (
                  <div key={row.key} role="listitem" className="min-w-0">
                    <CoverCard
                      compactTitle
                      link={Link}
                      title={name}
                      {...(row.label.lang ? { titleLang: row.label.lang } : {})}
                      href={literaryDestination(row.id, name, locale, back, realm, page.context)}
                      cover={{
                        subject: { id: row.id, title: name, types: [row.type] },
                        cover: row.cover ?? null,
                        suitability: reader.suitability,
                        src: coverSrc,
                      }}
                      secondary={
                        notes.length ? (
                          <span className="text-sm text-muted-foreground">
                            {notes.map((note) => note.text).join(' · ')}
                          </span>
                        ) : null
                      }
                    />
                  </div>
                );
              })}
            </CoverPreview>
          )}
        </SubjectListPreview>
      )}
    </OverviewSection>
  );
}

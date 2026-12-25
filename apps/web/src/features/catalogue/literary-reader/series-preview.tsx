import { CoverCard, CoverRow } from '@rezics/ui/cover-card';
import { defaultCoverRatio } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { useRouter } from '@tanstack/react-router';
import { useContext, useId, type MouseEvent } from 'react';
import { rememberHistoryReturnFocus } from '../../../shell/history-return-focus';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { qualifiedNotes } from '../../../subject/qualified-relations';
import type { Reader } from '../../../subject/reader';
import { OverviewSection, OverviewSectionCount } from '../../pages/overview-section';
import type { SubjectPageData } from '../../pages/page-model';
import { pageText, type PageLink } from '../../pages/shared';
import { SeriesMembershipContext } from '../../pages/series-membership';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { subjectBody } from '../../pages/subject-read';
import { literaryFocusId } from '../literary-visit/navigation';
import { literaryGrain, type LiteraryRow } from './model';
import { literaryAddress, literaryDestination } from './navigation';
import { LiteraryStatus } from './sections';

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
  const router = useRouter({ warn: false });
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
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    const href = event.currentTarget.getAttribute('href');
    if (
      !router ||
      !href ||
      !rememberHistoryReturnFocus(router, 'series-overview', event, page.requestedReader ?? undefined)
    )
      return;
    event.preventDefault();
    void router.navigate({ href });
  };
  const title =
    rows.length && rows.every((row) => literaryGrain(row.type, catalogue.definitions) === 'work')
      ? m.book_contents_published_volumes({}, o)
      : m.subject_works({}, o);
  const list = (
    <CoverRow
      key={membership.key}
      ratio={defaultCoverRatio}
      label={[title, address.label].filter(Boolean).join(' · ')}
      layout="container"
      navigation={{ previous: m.book_contents_previous_works({}, o), next: m.book_contents_next_works({}, o) }}
    >
      {rows.map((row) => {
        const name = row.label.text || m.subject_value_unlabelled({}, o);
        const notes = qualifiedNotes(row.statement, row.related, locale);
        const focus = focusFor(row);
        const back = literaryAddress({ ...address, view: 'overview', focus });
        return (
          <div key={row.key} id={literaryFocusId(focus)} className="min-w-0 scroll-my-24">
            <CoverCard
              link={(props) => <Link {...props} data-history-return-key={focus} />}
              href={literaryDestination(row.id, name, locale, back, realm, page.context)}
              onClick={open}
              title={name}
              {...(row.label.lang ? { titleLang: row.label.lang } : {})}
              cover={{
                subject: { id: row.id, title: name, types: [row.type] },
                cover: row.cover ?? null,
                suitability: reader.suitability,
                src: coverSrc,
                decorative: true,
              }}
              secondary={notes.length ? <MetaLine items={notes.map((note) => note.text)} /> : null}
            />
          </div>
        );
      })}
    </CoverRow>
  );
  return (
    <OverviewSection
      data-slot="literary-series-preview"
      headingId={headingId}
      title={title}
      count={!withheld && state === 'ready' && <OverviewSectionCount count={native.count} locale={locale} />}
      link={Link}
      href={
        page.views?.includes('contents')
          ? withSubjectVisitReturn(literaryAddress({ ...address, view: 'contents' }), returnTo ?? '', locale)
          : undefined
      }
    >
      {state !== 'ready' && <LiteraryStatus state={state} locale={locale} />}
      {rows.length > 0 && list}
    </OverviewSection>
  );
}

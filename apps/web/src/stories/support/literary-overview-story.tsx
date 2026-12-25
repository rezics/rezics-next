import { useState, useCallback } from 'react';
import { book, bookEditions, bookSeries, bookSummary } from '../../kernel/fixtures/book-showcase';
import { prepareTideArchive } from '../../kernel/fake/book-catalogue-stress';
import { prepareBookVisit } from './book-showcase-story';
import type { BookScenario } from '../../kernel/fake/book-showcase';
import accounts from '../../kernel/recorded/accounts.json';
import { subjectViewHref } from '../../subject/subject-href';
import { SubjectPage, subjectBody, type SubjectPageData } from '../../features/pages/subject';
import { subjectPageMessages, viewTabLabels } from '../../features/pages/route-support';
import { subjectTabs } from '../../features/pages/views';
import { getLocale } from '../../paraglide/runtime';
import { AppShell } from '../../shell/shell';
import { PageStory, PatternStory, pagePaths } from '../page';
import recording from '../../kernel/recorded/subject-page.json';
import recordedSubject from '../../kernel/recorded/subject.json';

/** Supplied native response shape with a supplied cover; illustrative density, not new native evidence. */
export function LiteraryOverviewStory() {
  const [page] = useState(() => {
    const page = structuredClone(recording) as unknown as SubjectPageData;
    const read = subjectBody(page)!;
    if (read.summary) read.summary.cover = structuredClone(recordedSubject.summary.cover) as typeof read.summary.cover;
    read.subject.aliases = { ...read.subject.aliases, en: ['The Little Prince', 'The prince from asteroid B 612'] };
    read.subject.statements['schema:wordCount'] = [
      {
        id: 'supplied-word-count',
        rank: 'normal',
        property: { id: 'schema:wordCount', data_type: 'quantity' },
        value: { type: 'value', content: { amount: '+17000', unit: '1' } },
        qualifiers: [],
        references: [],
        rezics: { release: read.subject.release, revision: read.subject.revision },
      },
    ];
    return page;
  });
  return (
    <PatternStory visitor="Signed Out" path={pagePaths.subject}>
      <AppShell>
        <SubjectPage
          page={page}
          locale={getLocale()}
          messages={subjectPageMessages()}
          tabs={subjectTabs(page)}
          tabLabels={viewTabLabels()}
          renderJsonLd={false}
        />
      </AppShell>
    </PatternStory>
  );
}

// An exact edition opens separately. The originating bibliography retains its own filters and comparison.
function editionPreview(url: URL, visitor: boolean) {
  const [, locale, resource, id] = url.pathname.split('/');
  if (locale !== getLocale() || resource !== 'subjects' || !bookEditions.some((item) => item.id === id)) return;
  const preview = new URL('iframe.html', window.location.href);
  preview.searchParams.set('viewMode', 'story');
  preview.searchParams.set(
    'id',
    visitor ? 'pages-subjects-literary-work--edition' : 'pages-subjects-literary-grain-visit--edition-and-work',
  );
  preview.searchParams.set('globals', 'locale:' + locale);
  preview.searchParams.set('edition', url.pathname + url.search);
  return preview;
}
const publicEdition = (url: URL) => editionPreview(url, true);
const memberEdition = (url: URL) => editionPreview(url, false);

/** The ordinary Subject route supplies the frame, tabs, synopsis, reviews and current reader. */
export function LiteraryVisit({
  subject,
  view,
  state = 'rich',
  visitor = false,
}: {
  subject: 'series' | 'work' | 'edition';
  view: 'overview' | 'contents' | 'editions';
  state?: BookScenario;
  visitor?: boolean;
}) {
  const locale = getLocale();
  const prepareFixture = useCallback(() => {
    const endVisit = prepareBookVisit(state, !visitor);
    const endPublication = subject === 'series' ? prepareTideArchive() : undefined;
    return () => {
      endPublication?.();
      endVisit();
    };
  }, [state, subject, visitor]);
  const selected = new URLSearchParams(window.location.search).get('edition');
  const edition = bookEditions.find((item) => item.id === selected?.split('/')[3]);
  const id = subject === 'series' ? bookSeries.id : subject === 'edition' ? (edition ?? bookEditions[2]!).id : book.id;
  const label = bookSummary(id, locale).label.value;
  return (
    <PageStory
      previewNewTabs={visitor ? publicEdition : memberEdition}
      accountId={visitor ? undefined : accounts.accounts[0]!.id}
      visitor={visitor ? 'Signed Out' : 'Signed In'}
      credentialMode={visitor ? 'anonymous' : 'session'}
      path={
        subject === 'edition' && edition && selected?.startsWith(`/${locale}/subjects/${edition.id}/`)
          ? selected
          : subjectViewHref({ id, label }, locale, view)
      }
      prepareFixture={prepareFixture}
      audienceFixture={state === 'rich' ? 'book' : undefined}
      ratingsFixture="subject-ratings-global"
    />
  );
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { progressView } from '../activity/progress/progress-label';
import { gameWork } from '../playlog';
import { GamePlayLinks, GameShelfNavigation } from '../playlog-links';
import { RecordNavigation, useRecordPages } from '../record-pages';
import { rowRatio, SubjectIdentity } from '../subject-row';
import { displayLibraryTitle } from '../title';
import { LibraryNavigation } from '../workspace/library-nav';
import { LibraryWorkspace } from '../workspace/panes';
import { useCurrentLibraryNavigation } from '../workspace/pins-current';
import { LibrarySections } from '../workspace/sections';
import { loadVisualNovelShelf } from './visual-novels-read';

export function VisualNovelShelf({
  viewer,
  credential,
  current,
}: {
  viewer: string;
  credential: string;
  current: () => boolean;
}) {
  const locale = getLocale();
  const title = m.library_playlog_visual_novels();
  const [visit] = useState(() => crypto.randomUUID());
  const position = useRecordPages(() => {});
  const navigation = useCurrentLibraryNavigation(locale, 8, `/${locale}/library/visual-novels`);
  const read = useQuery({
    queryKey: ['visual-novel-shelf', visit, position.cursor],
    queryFn: ({ signal }) =>
      position.readPage(
        signal,
        async (cursor) => {
          if (!current()) throw new Error('Library reader changed');
          const page = await loadVisualNovelShelf({
            headers: { 'X-CSRF-Token': credential },
            data: { viewer, ...(cursor && { cursor }) },
            signal,
          });
          if (!current()) throw new Error('Library reader changed');
          return page;
        },
        (page) => !page.entries.length,
      ),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const page = read.isSuccess && !read.isFetching && current() ? read.data : null;
  const ratio = rowRatio(page?.entries.map(({ subject }) => subject) ?? []);
  return (
    <LibraryWorkspace
      className="mx-auto w-full min-w-0 max-w-7xl space-y-4"
      header={
        <header className="flex min-w-0 items-center gap-2 border-b">
          <LibraryNavigation
            besideTitle
            current="visual-novels"
            locale={locale}
            pins={navigation.data?.pins ?? { state: 'closed' }}
            collections={navigation.data?.collections ?? []}
            collectionsState={navigation.data?.collectionsState ?? (navigation.isError ? 'unavailable' : 'preparing')}
          />
          <LibrarySections active="shelf" locale={locale} />
        </header>
      }
    >
      <div className="space-y-3" data-record-view="">
        <PageHeading>{title}</PageHeading>
        {page && <GameShelfNavigation locale={locale} view={{ type: gameWork }} scope={page.scope} visualNovels />}
        <div ref={page ? position.restore : undefined} tabIndex={-1} aria-busy={read.isFetching} className="space-y-4">
          <RecordNavigation
            position={position}
            order={m.library_sort_activity()}
            next={page?.next}
            disabled={read.isFetching}
            retry={read.isError ? () => void read.refetch() : undefined}
          />
          {read.isFetching && <p role="status">{m.library_dynamic_retry_pending()}</p>}
          {page && !page.entries.length && (
            <p role="status">
              {page.next || position.offset
                ? m.library_label_window_empty()
                : m.library_type_empty_title({ type: title })}
            </p>
          )}
          {page && page.entries.length > 0 && (
            <ul className="space-y-6">
              {page.entries.map((entry, index) => {
                const name = displayLibraryTitle(entry.subject!.label, locale).text;
                return (
                  <li
                    key={entry.subjectId}
                    data-record-key={entry.subjectId}
                    className="grid min-w-0 items-center gap-x-5 gap-y-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,45%)]"
                  >
                    <SubjectIdentity
                      subject={entry.subject}
                      ratio={ratio}
                      onVisit={(event) => position.visit(event, entry.subjectId, index)}
                    >
                      {entry.stateLabel}
                    </SubjectIdentity>
                    <GamePlayLinks
                      entry={entry}
                      name={name}
                      locale={locale}
                      isCurrent={current}
                      progressAdmitted={current}
                      measure={progressView(entry.activeProgressSession ?? null, locale)?.text}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {page && page.entries.length > 4 && (page.next || position.offset > 0) && (
            <RecordNavigation position={position} disabled={false} next={page.next} />
          )}
        </div>
      </div>
    </LibraryWorkspace>
  );
}

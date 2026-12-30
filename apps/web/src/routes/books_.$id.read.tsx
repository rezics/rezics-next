import { createFileRoute, useRouter } from '@tanstack/react-router';
import {
  continuingBookChapter,
  HostedBookVisitView,
  hostedBookNavigationForRouter,
  hostedBookSessionSubject,
} from '../books/reader/route';
import { parseHostedBookSearch } from '../books/reader/address';
import { loadBookReaderVisit } from '../books/reader/route-visit';
import type { BookChapterPage } from '../books/reader/source';
import { HostedReaderProgress } from '../books/reader/progress';
import { DownloadedBookChapters } from '../books/reader/downloaded-chapters';
import { OfflineBookVisitView, useOfflineBookConnectivity } from '../books/reader/native-offline';
import { QueryClientContext } from '@tanstack/react-query';
import { useCallback, useContext, useLayoutEffect } from 'react';
import { savedChapterExit } from '../library/continue/hosted-checkpoint-return';
import { cancelIncomingPassage, passageExit } from '../library/continue/passage-directory-return';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

/** The books_ segment keeps the localized reader URL while mounting it beside the Book catalogue. */
export const Route = createFileRoute('/books_/$id/read')({
  staticData: { sessionReread: 'unless-prepared', continuingReading: continuingBookChapter },
  validateSearch: parseHostedBookSearch,
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  // Leave the admitted text mounted while an adjacent address resolves.
  pendingMs: Infinity,
  pendingMinMs: 0,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps, abortController }) =>
    loadBookReaderVisit({ catalogueId: params.id, locale: getLocale(), search: deps }, abortController.signal),
  head: ({ match }) =>
    pageHead({ title: m.book_reader_title(), robots: 'noindex, follow' }, pageHeadContext(match.pathname)),
  pendingComponent: BookReaderPending,
  component: BookReaderRoute,
});

function BookReaderPending() {
  const search = Route.useSearch();
  const catalogues = search.view === 'catalogues';
  const contents = search.view === 'contents' || (search.view === undefined && !search.occurrence);
  return (
    <div aria-busy="true" className="mx-auto grid max-w-3xl gap-4 px-4 py-8">
      <h1 className="text-2xl font-semibold">
        {search.view === 'opening'
          ? m.arc_reader_book_opening()
          : catalogues
            ? m.rw_home_books()
            : contents
              ? m.book_reader_contents()
              : m.book_reader_title()}
      </h1>
      <p role="status">{m.book_reader_loading()}</p>
    </div>
  );
}

function BookReaderRoute() {
  const visit = Route.useLoaderData();
  const responseVersion = Route.useMatch({ select: (match) => match.updatedAt });
  const router = useRouter();
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const client = useContext(QueryClientContext);
  const locale = getLocale();
  const reload = useCallback(() => void router.invalidate(), [router]);
  const navigate = (href: string) => void router.navigate({ href });
  useOfflineBookConnectivity({ catalogueId: id, locale, search }, reload);
  const currentHref = visit.state === 'offline-ready' ? visit.book.download.href : undefined;
  const downloads =
    visit.state === 'opening' ? null : (
      <DownloadedBookChapters key={currentHref} locale={locale} navigate={navigate} currentHref={currentHref} />
    );
  // Only the original account's admitted chapter can keep a pending jump through mount.
  useLayoutEffect(() => {
    if (
      visit.state !== 'ready' ||
      visit.address.kind !== 'chapter' ||
      visit.admission.viewer.kind !== 'session' ||
      !passageExit(router, locale, visit.admission.viewer.subject)
    )
      cancelIncomingPassage(router);
  }, [visit, router, locale]);
  if (visit.state === 'offline-ready' || visit.state === 'offline-unavailable')
    return (
      <>
        {downloads}
        <OfflineBookVisitView
          key={JSON.stringify([locale, id, search])}
          visit={visit}
          locale={locale}
          reload={reload}
        />
      </>
    );
  const chapter = visit.state === 'ready' && visit.address.kind === 'chapter';
  const navigation = hostedBookNavigationForRouter(
    router,
    client,
    visit.state === 'ready' ? visit.admission.viewer.kind : 'session',
  );
  const subjectId = visit.state === 'ready' ? visit.subjectId : search.subject;
  const viewer = hostedBookSessionSubject(visit);
  return (
    <>
      {!chapter && downloads}
      <HostedBookVisitView
        chapterDownloads={chapter && downloads}
        visit={visit}
        responseVersion={responseVersion}
        navigation={navigation}
        savedExit={
          viewer && client && subjectId ? savedChapterExit(router, client, locale, viewer, subjectId) : undefined
        }
        resolvePassageExit={
          client && !subjectId && search.view === 'chapter'
            ? (account) => passageExit(router, locale, account)
            : undefined
        }
        location={{ catalogueId: id, search }}
        locale={locale}
        navigate={navigate}
        replaceChapter={async (href) => {
          await router.navigate({ href, replace: true, resetScroll: false });
        }}
        reload={reload}
        {...(visit.state === 'ready' && viewer && subjectId
          ? {
              renderProgress: (page: BookChapterPage, isCurrent: () => boolean) => (
                <HostedReaderProgress
                  key={JSON.stringify([viewer, subjectId, page.address])}
                  page={page}
                  viewer={viewer}
                  subjectId={subjectId}
                  locale={locale}
                  isCurrent={isCurrent}
                  navigate={navigate}
                />
              ),
            }
          : {})}
      />
    </>
  );
}

import { createFileRoute, useRouter } from '@tanstack/react-router';
import { HostedBookVisitView, hostedBookNavigationForRouter } from '../books/reader/route';
import { parseHostedBookSearch } from '../books/reader/address';
import { readHostedBookVisit } from '../books/reader/native-visit';
import type { BookChapterPage } from '../books/reader/source';
import { HostedReaderProgress } from '../books/reader/progress';
import { DownloadedBookChapters } from '../books/reader/downloaded-chapters';
import { loadOfflineBookVisit, OfflineBookVisitView, useOfflineBookConnectivity } from '../books/reader/native-offline';
import { QueryClientContext } from '@tanstack/react-query';
import { useCallback, useContext } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { narrataPlayLabel } from '../narrata/book';

/** The books_ segment keeps the localized reader URL while mounting it beside the Book catalogue. */
export const Route = createFileRoute('/books_/$id/read')({
  staticData: { sessionReread: 'unless-prepared' },
  validateSearch: parseHostedBookSearch,
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  pendingMs: 0,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, deps, abortController }) => {
    const data = { catalogueId: params.id, locale: getLocale(), search: deps };
    const { signal } = abortController;
    return (await loadOfflineBookVisit(data, signal)) ?? readHostedBookVisit({ data, signal });
  },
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
        {catalogues ? m.book_reader_catalogues_heading() : contents ? m.book_reader_contents() : m.book_reader_title()}
      </h1>
      <p role="status">{m.book_reader_loading()}</p>
      {contents ? <p className="text-sm text-muted-foreground">{m.book_reader_contents_recovery()}</p> : null}
    </div>
  );
}

function BookReaderRoute() {
  const visit = Route.useLoaderData();
  const router = useRouter();
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const client = useContext(QueryClientContext);
  const locale = getLocale();
  const reload = useCallback(() => void router.invalidate(), [router]);
  const navigate = (href: string) => void router.navigate({ href });
  useOfflineBookConnectivity({ catalogueId: id, locale, search }, reload);
  const downloads = <DownloadedBookChapters locale={locale} navigate={navigate} />;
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
  const navigation = hostedBookNavigationForRouter(
    router,
    client,
    visit.state === 'ready' ? visit.admission.viewer.kind : 'session',
  );
  const reader = visit.state === 'ready' ? visit.admission.viewer : null;
  const subjectId = visit.state === 'ready' ? visit.subjectId : undefined;
  return (
    <>
      {downloads}
      {visit.state === 'ready' && visit.narrataPlayHref ? (
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <a className={buttonVariants({ variant: 'outline' })} href={visit.narrataPlayHref}>
            {narrataPlayLabel(locale)}
          </a>
        </div>
      ) : null}
      <HostedBookVisitView
        visit={visit}
        navigation={navigation}
        location={{ catalogueId: id, search }}
        locale={locale}
        navigate={navigate}
        reload={reload}
        {...(reader?.kind === 'session' && subjectId
          ? {
              renderProgress: (page: BookChapterPage, isCurrent: () => boolean) => (
                <HostedReaderProgress
                  key={JSON.stringify([reader.subject, subjectId, page.address])}
                  page={page}
                  viewer={reader.subject}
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

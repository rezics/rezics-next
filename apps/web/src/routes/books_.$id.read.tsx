import '#dev-route-styles/books/reader/display-settings.css';
import '#dev-route-styles/threads/post-reading.css';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import {
  HostedBookVisitView,
  hostedBookNavigationForRouter,
} from '../books/reader/route';
import { parseHostedBookSearch } from '../books/reader/address';
import { readHostedBookVisit } from '../books/reader/native-visit';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

/** The books_ segment keeps the localized reader URL while mounting it beside the Book catalogue. */
export const Route = createFileRoute('/books_/$id/read')({
  staticData: { sessionReread: true },
  validateSearch: parseHostedBookSearch,
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  pendingMs: 0,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps, abortController }) =>
    readHostedBookVisit({
      data: { catalogueId: params.id, locale: getLocale(), search: deps },
      signal: abortController.signal,
    }),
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
  const navigation = hostedBookNavigationForRouter(
    router,
    client,
    visit.state === 'ready' ? visit.admission.viewer.kind : 'session',
  );
  return (
    <HostedBookVisitView
      visit={visit}
      navigation={navigation}
      location={{ catalogueId: id, search }}
      locale={getLocale()}
      navigate={(href) => {
        void router.navigate({ href });
      }}
      reload={() => {
        void router.invalidate();
      }}
    />
  );
}

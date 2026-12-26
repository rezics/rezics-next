import { createFileRoute, notFound } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { PlaybackFrame } from '../narrata/playback-frame';
import { parsePlaySearch, playReadingLinks } from '../narrata/reading-address';
import { bookPreferenceFromSearch } from '../books/reader/address';
import { readHostedBookVisit } from '../books/reader/native-visit';
import { narrataPlayLabel } from '../narrata/book';
import { getLocale } from '../paraglide/runtime';
import { narrataReaderCopy } from '../narrata/reader-copy';
import { Button } from '@rezics/ui/shadcn/button';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

const Play = lazy(() => import('../narrata/play'));
export const Route = createFileRoute('/books_/$id/play')({
  staticData: { sessionReread: true, publicCache: false },
  validateSearch: parsePlaySearch,
  loaderDeps: ({ search }) => ({ release: search.release }),
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  loader: async ({ params, deps, abortController }) => {
    const visit = await readHostedBookVisit({
      data: { catalogueId: params.id, locale: getLocale(), search: { release: deps.release } },
      signal: abortController.signal,
    });
    if (visit.state === 'unavailable' || visit.state === 'changed') return { gamebookEntryId: null };
    if (visit.state !== 'ready' || !visit.narrataPlayHref || !visit.gamebookEntryId) throw notFound();
    return { gamebookEntryId: visit.gamebookEntryId };
  },
  head: ({ match }) =>
    pageHead({ title: narrataPlayLabel(getLocale()), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: NarrataPlayRoute,
});

function NarrataPlayRoute() {
  const { id } = Route.useParams();
  const { gamebookEntryId } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const preference =
    bookPreferenceFromSearch(search) ??
    (search.bodyLanguage ? { language: search.bodyLanguage, preferredLanguages: [] } : undefined);
  const locale = getLocale();
  if (!gamebookEntryId) {
    const copy = narrataReaderCopy(locale);
    return (
      <PlaybackFrame links={playReadingLinks(id, locale, search)} locale={locale}>
        <div className="mx-auto grid max-w-3xl justify-items-start gap-4 px-4 py-8">
          <p role="alert">{copy.unavailable}</p>
          <Button type="button" onClick={() => window.location.reload()}>
            {copy.retry}
          </Button>
        </div>
      </PlaybackFrame>
    );
  }
  return (
    <PlaybackFrame links={playReadingLinks(id, locale, search)} locale={locale}>
      <Suspense
        fallback={
          <p className="mx-auto max-w-3xl px-4 py-8" role="status">
            {narrataPlayLabel(locale)}
          </p>
        }
      >
        <Play
          catalogueId={id}
          release={search.release}
          locale={locale}
          gamebookEntryId={gamebookEntryId}
          readerOrigin={search}
          preference={preference}
          selectLanguage={({ language, preferredLanguages }) => {
            void navigate({
              replace: true,
              resetScroll: false,
              search: {
                ...search,
                language: language ?? 'automatic',
                preferred: preferredLanguages.length ? preferredLanguages.join(',') : undefined,
              },
            });
          }}
        />
      </Suspense>
    </PlaybackFrame>
  );
}

import { createFileRoute, notFound } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import * as v from 'valibot';
import { hostedId } from '../books/reader/native-api';
import { readHostedBookVisit } from '../books/reader/native-visit';
import { narrataPlayLabel } from '../narrata/book';
import { getLocale } from '../paraglide/runtime';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

const Play = lazy(() => import('../narrata/play'));
export const Route = createFileRoute('/books_/$id/play')({
  staticData: { sessionReread: true, publicCache: false },
  validateSearch: (search) => v.parse(v.object({ release: hostedId }), search),
  beforeLoad: requireSignedIn,
  loaderDeps: ({ search }) => search,
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  loader: async ({ params, deps, abortController }) => {
    const visit = await readHostedBookVisit({
      data: { catalogueId: params.id, locale: getLocale(), search: { release: deps.release } },
      signal: abortController.signal,
    });
    if (visit.state !== 'ready' || !visit.narrataPlayHref) throw notFound();
  },
  head: ({ match }) =>
    pageHead({ title: narrataPlayLabel(getLocale()), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: NarrataPlayRoute,
});

function NarrataPlayRoute() {
  const { id } = Route.useParams();
  const { release } = Route.useSearch();
  const locale = getLocale();
  return (
    <Suspense
      fallback={
        <p className="mx-auto max-w-3xl px-4 py-8" role="status">
          {narrataPlayLabel(locale)}
        </p>
      }
    >
      <Play catalogueId={id} release={release} locale={locale} />
    </Suspense>
  );
}

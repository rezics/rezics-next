import { createFileRoute } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { admittedPublicationReturn, publicationReturnForPlace } from '../threads/publication-return';
import { readDiscussionPublicationPage } from '../threads/reads';
import { loadAdmittedThreadComposer, NewThreadComposition } from '../threads/new-thread-composition';

export const Route = createFileRoute('/discussions_/new/$placeId')({
  beforeLoad: requireSignedIn,
  gcTime: 0,
  validateSearch: (search: Record<string, unknown>) => {
    const returnTo = admittedPublicationReturn(search.returnTo);
    return returnTo ? { returnTo } : {};
  },
  loader: ({ params, context }) =>
    loadAdmittedThreadComposer(context.queryClient, (expectedReaderSubject) =>
      readDiscussionPublicationPage({ data: { placeId: params.placeId, expectedReaderSubject } }),
    ),
  head: ({ match }) =>
    pageHead({ title: m.thread_new_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: DiscussionComposer,
  notFoundComponent: DiscussionUnavailable,
});

function DiscussionUnavailable() {
  const { placeId } = Route.useParams();
  const { returnTo } = Route.useSearch();
  const href = publicationReturnForPlace(returnTo, placeId, getLocale());
  return (
    <section className="mx-auto max-w-2xl space-y-4 py-6">
      <h1 className="text-xl font-semibold">{m.thread_new_heading()}</h1>
      <p role="status">{m.board_start_unavailable()}</p>
      {href ? (
        <a href={href} className={buttonVariants({ variant: 'outline' })}>
          {m.board_reading_return()}
        </a>
      ) : null}
    </section>
  );
}

function DiscussionComposer() {
  const { destination, publication, idempotencyKey, readerAdmission } = Route.useLoaderData();
  const { credentialMode } = Route.useRouteContext();
  const locale = getLocale();
  const { returnTo } = Route.useSearch();
  const origin = publicationReturnForPlace(returnTo, publication.placeId, locale);
  return (
    <NewThreadComposition
      board={destination}
      publication={publication}
      publicationLabel={
        destination.realmId
          ? destination.title?.trim() || m.own_drafts_board_unavailable()
          : m.rating_population_source_global()
      }
      idempotencyKey={idempotencyKey}
      readerAdmission={readerAdmission}
      credentialMode={credentialMode}
      returnTo={origin ?? (destination.realmId ? `/${locale}/realms/${destination.realmId}` : `/${locale}/discussions`)}
    />
  );
}

import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { isReadingMeetingId } from '../community/reading-schedule';
import { realmReadingMeetingAnchor, realmReadingScheduleHeading } from '../community/realm-reading-return';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { admittedPublicationReturn, publicationReturnForPlace } from '../threads/publication-return';
import { isPublicationScopeId } from '../threads/publication-scope';
import { readDiscussionPublicationPage } from '../threads/new-thread-page';
import { loadAdmittedThreadComposer, NewThreadComposition } from '../threads/new-thread-composition';

type DiscussionSearch = { returnTo?: string; meeting?: string | null; bookPoll?: 'next' };

function discussionReturn({ meeting, returnTo, bookPoll }: DiscussionSearch, placeId: string) {
  const locale = getLocale();
  if (bookPoll && isPublicationScopeId(placeId) && placeId !== PAGE_GLOBAL_CONTEXT)
    return `/${locale}/realms/${placeId}#${realmReadingScheduleHeading}`;
  if (meeting === undefined) return publicationReturnForPlace(returnTo, placeId, locale);
  if (meeting && isPublicationScopeId(placeId) && placeId !== PAGE_GLOBAL_CONTEXT)
    return `/${locale}/realms/${placeId}#${realmReadingMeetingAnchor(meeting)}`;
}

export const Route = createFileRoute('/discussions_/new/$placeId')({
  beforeLoad: requireSignedIn,
  gcTime: 0,
  validateSearch: (search: Record<string, unknown>): DiscussionSearch => {
    if (search.bookPoll !== undefined)
      return search.bookPoll === 'next' && search.meeting === undefined ? { bookPoll: 'next' } : { meeting: null };
    if (search.meeting !== undefined) return { meeting: isReadingMeetingId(search.meeting) ? search.meeting : null };
    const returnTo = admittedPublicationReturn(search.returnTo);
    return returnTo ? { returnTo } : {};
  },
  loaderDeps: ({ search }) => ({ meeting: search.meeting, bookPoll: search.bookPoll }),
  loader: ({ params, context, deps }) => {
    if (deps.meeting === null) throw notFound();
    return loadAdmittedThreadComposer(context.queryClient, (expectedReaderSubject) =>
      readDiscussionPublicationPage({
        data: {
          placeId: params.placeId,
          expectedReaderSubject,
          ...(deps.meeting ? { meetingId: deps.meeting } : {}),
          ...(deps.bookPoll ? { bookPoll: deps.bookPoll } : {}),
        },
      }),
    );
  },
  head: ({ match }) =>
    pageHead({ title: m.thread_new_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: DiscussionComposer,
  notFoundComponent: DiscussionUnavailable,
});

function DiscussionUnavailable() {
  const { placeId } = Route.useParams();
  const search = Route.useSearch();
  const href = discussionReturn(search, placeId);
  return (
    <section className="mx-auto max-w-2xl space-y-4 py-6">
      <h1 className="text-xl font-semibold">{m.thread_new_heading()}</h1>
      <p role="status">{search.meeting !== undefined ? m.gapmeeting_unavailable() : m.board_start_unavailable()}</p>
      {href ? (
        <a href={href} className={buttonVariants({ variant: 'outline', className: 'ui-control' })}>
          {search.bookPoll
            ? m.realm_reading_schedule_heading()
            : search.meeting
              ? m.gapmeeting_return()
              : href === `/${getLocale()}/realms/${placeId}`
                ? m.realm_place_return()
                : m.board_reading_return()}
        </a>
      ) : null}
    </section>
  );
}

function DiscussionComposer() {
  const { destination, publication, idempotencyKey, readerAdmission, meeting, bookChoices } = Route.useLoaderData();
  const { credentialMode } = Route.useRouteContext();
  const locale = getLocale();
  const search = Route.useSearch();
  const origin = discussionReturn(search, publication.placeId);
  if (
    search.meeting !== meeting?.id ||
    Boolean(search.bookPoll) !== Boolean(bookChoices) ||
    ((meeting || bookChoices) && (!origin || destination.realmId !== publication.placeId))
  )
    return <DiscussionUnavailable />;
  return (
    <NewThreadComposition
      board={destination}
      publication={publication}
      {...(meeting ? { meeting: { ...meeting, readId: idempotencyKey } } : {})}
      {...(bookChoices ? { bookChoices } : {})}
      publicationLabel={
        destination.realmId
          ? destination.title?.trim() || m.own_drafts_board_unavailable()
          : m.subject_discussion_global()
      }
      idempotencyKey={idempotencyKey}
      readerAdmission={readerAdmission}
      credentialMode={credentialMode}
      returnTo={origin ?? (destination.realmId ? `/${locale}/realms/${destination.realmId}` : `/${locale}/discussions`)}
    />
  );
}

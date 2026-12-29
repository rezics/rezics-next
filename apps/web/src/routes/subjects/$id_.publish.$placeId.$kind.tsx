import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { subjectPublicationReturn } from '../../features/pages/subject-community-navigation';
import { subjectCommunityVisitReturn } from '../../features/pages/subject-visit-navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { NotFoundPage } from '../../shell/route-state';
import { subjectViewHref } from '../../subject/subject-href';
import { admittedPublicationReturn, publicationReturnForPlace } from '../../threads/publication-return';
import { subjectTitle } from '../../threads/subjects';
import { readSubjectPublicationPage } from '../../threads/new-thread-page';
import { loadAdmittedThreadComposer, NewThreadComposition } from '../../threads/new-thread-composition';

export const Route = createFileRoute('/subjects/$id_/publish/$placeId/$kind')({
  beforeLoad: requireSignedIn,
  gcTime: 0,
  loader: ({ params, context }) => {
    const { id: subjectId, placeId, kind } = params;
    if (kind !== 'discussion' && kind !== 'review' && kind !== 'question') throw notFound();
    return loadAdmittedThreadComposer(context.queryClient, (expectedReaderSubject) =>
      readSubjectPublicationPage({
        data: {
          subjectId,
          placeId,
          kind,
          expectedReaderSubject,
        },
      }),
    );
  },
  validateSearch: (search: Record<string, unknown>) => {
    const returnTo =
      subjectCommunityVisitReturn(search.returnTo, getLocale()) ?? admittedPublicationReturn(search.returnTo);
    return returnTo ? { returnTo } : {};
  },
  head: ({ match, params }) => {
    const title =
      params.kind === 'question'
        ? m.thread_question_write()
        : params.kind === 'review'
          ? m.thread_review_write()
          : m.thread_new_heading();
    return pageHead({ title, robots: 'noindex, nofollow' }, pageHeadContext(match.pathname));
  },
  component: SubjectPublicationComposer,
  notFoundComponent: SubjectPublicationUnavailable,
});

function SubjectPublicationUnavailable() {
  const { kind, placeId, id } = Route.useParams();
  const { returnTo } = Route.useSearch();
  const review = kind === 'review';
  const href = review
    ? subjectPublicationReturn(returnTo, [id], getLocale())
    : kind === 'question' && publicationReturnForPlace(returnTo, placeId, getLocale());
  if (!href) return <NotFoundPage />;
  return (
    <section className="mx-auto max-w-2xl space-y-4 py-6">
      <h1 className="text-xl font-semibold">{review ? m.thread_review_write() : m.thread_question_write()}</h1>
      <p role="status">{review ? m.thread_review_unavailable() : m.board_start_unavailable()}</p>
      <a href={href} className={buttonVariants({ variant: 'outline', className: 'ui-control' })}>
        {review ? m.library_subject_return_reader() : m.board_directory_discussion()}
      </a>
    </section>
  );
}

function SubjectPublicationComposer() {
  const { subject, place, publication, destination, idempotencyKey, readerAdmission, existingReview } =
    Route.useLoaderData();
  const { returnTo } = Route.useSearch();
  const { credentialMode } = Route.useRouteContext();
  const locale = getLocale();
  const label = subjectTitle(subject, locale) ?? m.subject_value_unlabelled();
  const question = publication.kind === 'discussion' && publication.question;
  const view = publication.kind === 'review' ? 'reviews' : question ? 'questions' : 'discussion';
  const search = new URLSearchParams();
  if (publication.placeId !== PAGE_GLOBAL_CONTEXT) search.set('realm', publication.placeId);
  const anchor =
    publication.kind === 'review'
      ? 'subject-community-reviews'
      : question
        ? 'subject-community-feed'
        : 'subject-community-threads';
  const returnHref =
    (question ? publicationReturnForPlace(returnTo, publication.placeId, locale) : undefined) ??
    subjectPublicationReturn(returnTo, [subject.id], locale) ??
    `${subjectViewHref({ id: subject.id, label }, locale, view, search.toString())}#${anchor}`;
  const placeLabel = place.kind === 'realm' ? place.title : m.subject_discussion_global();
  return (
    <NewThreadComposition
      board={destination}
      publication={publication}
      publicationLabel={placeLabel}
      idempotencyKey={idempotencyKey}
      readerAdmission={readerAdmission}
      credentialMode={credentialMode}
      returnTo={returnHref}
      presetSubject={subject.id}
      presetSubjectTitle={label}
      presetSubjectType={subject.type}
      existingReview={existingReview}
      {...(subject.artwork ? { reviewArtwork: subject.artwork } : {})}
    />
  );
}

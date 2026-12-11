import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { subjectPublicationReturn } from '../../features/pages/subject-community-navigation';
import { subjectCommunityVisitReturn } from '../../features/pages/subject-visit-return';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { subjectViewHref } from '../../subject/subject-href';
import { readSubjectPublicationPage } from '../../threads/reads';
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
    const returnTo = subjectCommunityVisitReturn(search.returnTo, getLocale());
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
});

function SubjectPublicationComposer() {
  const { subject, place, publication, destination, idempotencyKey, readerAdmission } = Route.useLoaderData();
  const { returnTo } = Route.useSearch();
  const { credentialMode } = Route.useRouteContext();
  const label = subject.label ?? m.subject_value_unlabelled();
  const locale = getLocale();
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
    subjectPublicationReturn(returnTo, [subject.id], locale) ??
    `${subjectViewHref({ id: subject.id, label }, locale, view, search.toString())}#${anchor}`;
  const placeLabel = place.kind === 'realm' ? place.title : m.rating_population_source_global();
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
    />
  );
}

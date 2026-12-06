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
import { loadAdmittedThreadComposer, NewThreadComposition } from '../boards/$id_.new';

export const Route = createFileRoute('/subjects/$id_/publish/$placeId/$kind')({
  beforeLoad: requireSignedIn,
  gcTime: 0,
  loader: ({ params, context }) => {
    const { id: subjectId, placeId, kind } = params;
    if (kind !== 'discussion' && kind !== 'review') throw notFound();
    return loadAdmittedThreadComposer(context.queryClient, (expectedReaderSubject) =>
      readSubjectPublicationPage({ data: { subjectId, placeId, kind, expectedReaderSubject } }),
    );
  },
  validateSearch: (search: Record<string, unknown>) => {
    const returnTo = subjectCommunityVisitReturn(search.returnTo, getLocale());
    return returnTo ? { returnTo } : {};
  },
  head: ({ match }) =>
    pageHead({ title: m.thread_new_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: SubjectPublicationComposer,
});

function SubjectPublicationComposer() {
  const { subject, place, publication, destination, idempotencyKey, readerAdmission } = Route.useLoaderData();
  const { returnTo } = Route.useSearch();
  const { credentialMode } = Route.useRouteContext();
  const label = subject.label ?? m.subject_value_unlabelled();
  const locale = getLocale();
  const view = publication.kind === 'review' ? 'reviews' : 'discussion';
  const search = publication.placeId === PAGE_GLOBAL_CONTEXT ? '' : `realm=${encodeURIComponent(publication.placeId)}`;
  const anchor = publication.kind === 'review' ? 'subject-community-reviews' : 'subject-community-threads';
  const returnHref =
    subjectPublicationReturn(returnTo, [subject.id], locale) ??
    `${subjectViewHref({ id: subject.id, label }, locale, view, search)}#${anchor}`;
  return (
    <NewThreadComposition
      board={destination}
      publication={publication}
      publicationLabel={place.kind === 'realm' ? place.title : m.rating_population_source_global()}
      idempotencyKey={idempotencyKey}
      readerAdmission={readerAdmission}
      credentialMode={credentialMode}
      returnTo={returnHref}
      presetSubject={subject.id}
      presetSubjectTitle={label}
    />
  );
}

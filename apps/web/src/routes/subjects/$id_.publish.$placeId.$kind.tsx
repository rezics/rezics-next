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
import { isPublicationScopeId } from '../../threads/publication-scope';
import { readSubjectPublicationPage } from '../../threads/reads';
import { loadAdmittedThreadComposer, NewThreadComposition } from '../audiences/$id_.new';

export const Route = createFileRoute('/subjects/$id_/publish/$placeId/$kind')({
  beforeLoad: requireSignedIn,
  gcTime: 0,
  loaderDeps: ({ search: { audienceId } }) => ({ audienceId }),
  loader: ({ params, context, deps: { audienceId } }) => {
    const { id: subjectId, placeId, kind } = params;
    if (kind !== 'discussion' && kind !== 'review') throw notFound();
    return loadAdmittedThreadComposer(context.queryClient, (expectedReaderSubject) =>
      readSubjectPublicationPage({
        data: {
          subjectId,
          placeId,
          kind,
          ...(audienceId === undefined ? {} : { audienceId }),
          expectedReaderSubject,
        },
      }),
    );
  },
  validateSearch: (search: Record<string, unknown>) => {
    const returnTo = subjectCommunityVisitReturn(search.returnTo, getLocale());
    const { audienceId } = search;
    if (audienceId !== undefined && !isPublicationScopeId(audienceId)) throw notFound();
    return { ...(returnTo ? { returnTo } : {}), ...(audienceId === undefined ? {} : { audienceId }) };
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
  const search = new URLSearchParams();
  if (publication.placeId !== PAGE_GLOBAL_CONTEXT) search.set('realm', publication.placeId);
  if (publication.audienceId) search.set('board', publication.audienceId);
  const anchor = publication.kind === 'review' ? 'subject-community-reviews' : 'subject-community-threads';
  const returnHref =
    subjectPublicationReturn(returnTo, [subject.id], locale, publication.audienceId) ??
    `${subjectViewHref({ id: subject.id, label }, locale, view, search.toString())}#${anchor}`;
  const placeLabel = place.kind === 'realm' ? place.title : m.rating_population_source_global();
  return (
    <NewThreadComposition
      board={destination}
      publication={publication}
      publicationLabel={publication.audienceId ? (destination.title ?? placeLabel) : placeLabel}
      idempotencyKey={idempotencyKey}
      readerAdmission={readerAdmission}
      credentialMode={credentialMode}
      returnTo={returnHref}
      presetSubject={subject.id}
      presetSubjectTitle={label}
    />
  );
}

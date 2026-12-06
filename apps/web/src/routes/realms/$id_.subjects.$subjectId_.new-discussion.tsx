import { createFileRoute } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { subjectViewHref } from '../../subject/subject-href';
import { readRealmSubjectThreadPage } from '../../threads/reads';
import { threadCreationPreset, threadCreationSubjectRealm } from '../../threads/thread-creation-lifetime';
import { loadAdmittedThreadComposer, NewThreadComposition } from '../boards/$id_.new';

export const Route = createFileRoute('/realms/$id_/subjects/$subjectId_/new-discussion')({
  beforeLoad: requireSignedIn,
  gcTime: 0,
  loader: ({ params, context }) =>
    loadAdmittedThreadComposer(context.queryClient, (expectedReaderSubject) =>
      readRealmSubjectThreadPage({ data: { realmId: params.id, subjectId: params.subjectId, expectedReaderSubject } }),
    ),
  validateSearch: (search: Record<string, unknown>) => {
    const { returnTo } = threadCreationPreset(search);
    return returnTo ? { returnTo } : {};
  },
  head: ({ match }) =>
    pageHead({ title: m.thread_new_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: RealmSubjectComposer,
});

function RealmSubjectComposer() {
  const { id: realmId } = Route.useParams();
  const { subject, board, idempotencyKey, readerAdmission } = Route.useLoaderData();
  const { returnTo } = Route.useSearch();
  const { credentialMode } = Route.useRouteContext();
  const label = subject.label ?? m.subject_value_unlabelled();
  const locale = getLocale();
  const returnHref =
    returnTo && threadCreationSubjectRealm(subject.id, returnTo, locale) === realmId
      ? returnTo
      : `${subjectViewHref({ id: subject.id, label }, locale, 'discussion', `realm=${encodeURIComponent(realmId)}`)}#subject-community-threads`;
  return (
    <NewThreadComposition
      board={board}
      idempotencyKey={idempotencyKey}
      readerAdmission={readerAdmission}
      credentialMode={credentialMode}
      returnTo={returnHref}
      presetSubject={subject.id}
      presetSubjectTitle={label}
      realmSubjectId={subject.id}
    />
  );
}

import { createFileRoute } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { personalQuestionAction } from '../../ratings/personal-questions/actions';
import { readPersonalInventory } from '../../ratings/personal-questions/inventory';
import { PersonalQuestionsPage } from '../../ratings/personal-questions/page';
import { requireSignedIn } from '../../session/guard';
import { sessionQuery } from '../../session/query';
import { useReaderAddress, useReaderCurrentOrigin, useWorkspaceAdmission } from '../../session/reader';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { Button } from '@rezics/ui/shadcn/button';

const operations = [
  'rating.personal_directory',
  'rating.personal_answers',
  'rating.personal_questions',
  'rating.personal_answer_set',
] as const;

// No answer, wording, cursor or selection in router state, link previews or server HTML.
export const Route = createFileRoute('/library/ratings_/questions')({
  beforeLoad: requireSignedIn,
  head: ({ match }) =>
    pageHead({ title: m.rating_personal_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: MyQuestions,
});

function MyQuestions() {
  const locale = getLocale();
  const address = useReaderAddress('/library/ratings/questions', undefined, locale);
  const origin = useReaderCurrentOrigin(address.key, operations);
  const { value, exposure } = useWorkspaceAdmission(operations);
  if (origin.session.state === 'signed-out') return <p role="status">{m.library_my_ratings_signed_out()}</p>;
  const sessionFailed =
    origin.session.state === 'unavailable' || (origin.session.state === 'signed-in' && !origin.session.csrfToken);
  if (sessionFailed || (value.observation && (exposure.isError || exposure.data?.state === 'unavailable')))
    return (
      <div className="space-y-3">
        <p role="alert">{sessionFailed ? m.session_check_unavailable() : m.library_my_ratings_access_unavailable()}</p>
        <Button
          onClick={() => {
            if (sessionFailed) void origin.client.fetchQuery({ ...sessionQuery, staleTime: 0 }).catch(() => {});
            else void exposure.refetch({ cancelRefetch: false });
          }}
        >
          {m.subject_view_retry()}
        </Button>
      </div>
    );
  if (value.rejected || (value.observation && exposure.isSuccess && (!origin.allowed[0] || !origin.allowed[1])))
    return <p role="alert">{m.library_my_ratings_denied()}</p>;

  const reader = origin.subject;
  const credential = origin.session.csrfToken;
  if (!origin.hydrated || !reader || !credential || !origin.allowed[0] || !origin.allowed[1] || !address.isCurrent())
    return <p role="status">{m.library_my_ratings_preparing()}</p>;
  const expected = { expectedReader: reader, expectedCredential: credential };
  const headers = { 'X-CSRF-Token': credential };
  const current = () =>
    address.isCurrent() && origin.current(0) && origin.current(1) && origin.credential(0) === credential;
  const writable = !!origin.allowed[2] && !!origin.allowed[3];
  return (
    <PersonalQuestionsPage
      key={JSON.stringify(operations.map((_, index) => origin.readKey(index)))}
      locale={locale}
      port={{
        current,
        writable,
        read: (selection, signal) =>
          readPersonalInventory({ data: { ...expected, selection }, signal, headers }),
        exact: async (targetId, action, signal) => {
          if (!current() || !origin.current(2) || (action.kind === 'answer' && !origin.current(3)))
            return { kind: 'denied' };
          return personalQuestionAction({ data: { ...expected, targetId, action }, signal, headers });
        },
      }}
    />
  );
}

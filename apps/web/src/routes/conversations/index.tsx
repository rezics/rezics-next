import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { preparePrivatePage } from '../../kernel/client';
import { roleFilter } from '../../conversations/actions';
import { layout } from '../../conversations/common';
import { SubjectConversations } from '../../conversations/discovery';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { hostedId } from '../../studio/hosted-contract';

export const Route = createFileRoute('/conversations/')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: () => {
    preparePrivatePage();
  },
  validateSearch: (input: unknown) =>
    v.parse(v.strictObject({ subjectId: hostedId, role: v.exactOptional(roleFilter) }), input),
  head: ({ match }) =>
    pageHead({ title: m.conversation_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: Discovery,
});
function Discovery() {
  const search = Route.useSearch();
  const session = useSession();
  return (
    <div className={layout}>
      <SubjectConversations key={JSON.stringify([session.state, session.subject, search])} {...search} />
    </div>
  );
}

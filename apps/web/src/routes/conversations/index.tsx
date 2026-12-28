import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { roleFilter } from '../../conversations/actions';
import { SubjectConversationVisit } from '../../conversations/subject-visit';
import { preparePrivatePage } from '../../kernel/client';
import { routedIdSchema } from '../../kernel/routed-id';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

const subjectId = routedIdSchema();

export const Route = createFileRoute('/conversations/')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: () => {
    preparePrivatePage();
  },
  validateSearch: (input: unknown) => v.parse(v.strictObject({ subjectId, role: v.exactOptional(roleFilter) }), input),
  head: ({ match }) =>
    pageHead({ title: m.conversation_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: SubjectConversationVisit,
});

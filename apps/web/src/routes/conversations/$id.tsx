import { createFileRoute, notFound } from '@tanstack/react-router';
import * as v from 'valibot';
import { uuid } from '../../conversations/actions';
import { PublishedConversationVisit } from '../../conversations/published-visit';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/conversations/$id')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: ({ params }) => {
    preparePrivatePage();
    if (!v.is(uuid, params.id)) throw notFound();
  },
  validateSearch: (input: unknown) => v.parse(v.strictObject({ revisionId: v.exactOptional(uuid) }), input),
  head: ({ match }) =>
    pageHead({ title: m.conversation_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: PublishedConversationVisit,
});

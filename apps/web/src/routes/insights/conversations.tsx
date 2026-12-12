import { createFileRoute, notFound } from '@tanstack/react-router';
import * as v from 'valibot';
import { conversationCursor, conversationKind, type ConversationKind } from '../../insights/conversations/contract';
import { CreatorConversationsPage } from '../../insights/conversations/page';
import { privateRoute } from '../../insights/route';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/insights/conversations')({
  ...privateRoute,
  validateSearch: ({ kind, cursor }: Record<string, unknown>): { kind?: ConversationKind; cursor?: string } => {
    if (kind !== undefined && !v.is(conversationKind, kind)) throw notFound();
    if (cursor !== undefined && !v.is(conversationCursor, cursor)) throw notFound();
    return { ...(kind ? { kind } : {}), ...(cursor ? { cursor } : {}) };
  },
  head: ({ match }) => {
    const context = pageHeadContext(match.pathname);
    return pageHead(
      { title: m.rwcreatorreply_title({}, { locale: context.locale }), robots: 'noindex, nofollow' },
      context,
    );
  },
  component: function CreatorConversations() {
    const { kind, cursor } = Route.useSearch();
    return <CreatorConversationsPage kind={kind ?? 'discussion'} cursor={cursor ?? null} />;
  },
});

import { createFileRoute, notFound } from '@tanstack/react-router';
import * as v from 'valibot';
import {
  conversationCursor,
  conversationKind,
  conversationOrder,
  type Selection,
} from '../../insights/conversations/contract';
import { CreatorConversationsPage } from '../../insights/conversations/page';
import { privateRoute } from '../../insights/route';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/insights/conversations')({
  ...privateRoute,
  validateSearch: ({
    kind,
    cursor,
    order,
  }: Record<string, unknown>): { kind?: Selection['kind']; order?: Selection['order']; cursor?: string } => {
    if (kind !== undefined && !v.is(conversationKind, kind)) throw notFound();
    if (order !== undefined && !v.is(conversationOrder, order)) throw notFound();
    if (cursor !== undefined && !v.is(conversationCursor, cursor)) throw notFound();
    return { ...(order ? { order } : {}), ...(kind ? { kind } : {}), ...(cursor ? { cursor } : {}) };
  },
  head: ({ match }) => {
    const context = pageHeadContext(match.pathname);
    return pageHead(
      { title: m.rwcreatorreply_title({}, { locale: context.locale }), robots: 'noindex, nofollow' },
      context,
    );
  },
  component: function CreatorConversations() {
    const { kind, cursor, order } = Route.useSearch();
    return <CreatorConversationsPage order={order ?? 'newest'} kind={kind ?? 'discussion'} cursor={cursor ?? null} />;
  },
});

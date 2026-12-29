import { createFileRoute } from '@tanstack/react-router';
import { conversationSearch } from '../../insights/conversations/address';
import { CreatorConversationsPage } from '../../insights/conversations/page';
import { privateRoute } from '../../insights/route';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/insights/conversations')({
  ...privateRoute,
  validateSearch: conversationSearch,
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

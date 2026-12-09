import { createFileRoute } from '@tanstack/react-router';
import { inboxContent } from '../inbox/adapters/presentation';
import { InboxShellProvider, createInboxShellPort } from '../inbox';
import { setInboxResponsePolicy } from '../inbox/inbox-read';
import { InboxNoticeDetailPage } from '../inbox/inbox-notice-detail-page';
import { detailNoticeId, inboxPageSearch } from '../inbox/inbox-decode';
import { m } from '../paraglide/messages.js';

const inboxShell = createInboxShellPort();

export const Route = createFileRoute('/inbox_/notice')({
  validateSearch: (search: Record<string, unknown>) => ({
    noticeId: detailNoticeId(search.noticeId) ? search.noticeId : '',
    ...inboxPageSearch(search),
  }),
  loader: () => setInboxResponsePolicy(),
  head: () => ({
    meta: [{ title: m.inbox_notice_detail_heading() }, { name: 'robots', content: 'noindex, nofollow' }],
  }),
  component: InboxNoticeRoute,
});

function InboxNoticeRoute() {
  const { noticeId, ...address } = Route.useSearch();
  return (
    <InboxShellProvider port={inboxShell}>
      <InboxNoticeDetailPage address={address} noticeId={noticeId} content={inboxContent} />
    </InboxShellProvider>
  );
}

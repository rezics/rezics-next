import { createFileRoute } from '@tanstack/react-router';
import { inboxContent } from '../inbox/adapters/presentation';
import { InboxShellProvider, createInboxShellPort, setInboxResponsePolicy } from '../inbox';
import { InboxNoticeDetailPage } from '../inbox/inbox-notice-detail-page';
import { detailNoticeId, isInboxSelection } from '../inbox/inbox-decode';
import { MAX_INBOX_CURSOR_LENGTH } from '../inbox/inbox-work';
import { m } from '../paraglide/messages.js';

const inboxShell = createInboxShellPort();

export const Route = createFileRoute('/inbox_/notice')({
  validateSearch: (search: Record<string, unknown>) => ({
    noticeId: detailNoticeId(search.noticeId) ? search.noticeId : '',
    selection: isInboxSelection(search.selection) ? search.selection : 'all',
    ...(search.kind === 'mention' ? { kind: 'mention' as const } : {}),
    ...(typeof search.cursor === 'string' && search.cursor && search.cursor.length <= MAX_INBOX_CURSOR_LENGTH
      ? { cursor: search.cursor }
      : {}),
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

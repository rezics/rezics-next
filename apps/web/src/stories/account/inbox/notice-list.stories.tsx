import { recordedReply } from '../../../kernel/fake/notifications';
import subject from '../../../kernel/recorded/subject.json';
import recordedThread from '../../../kernel/recorded/thread.json';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { InboxPageView, InboxRows } from '../../../inbox/inbox-page';
import { inboxContent } from '../../../inbox/adapters/presentation';
import {
  readInboxPage,
  readyInboxPage,
  type InboxPage,
  type InboxPageQuery,
  type ResolvedInboxPage,
} from '../../../inbox/inbox-read';
import { UnreadBadgeView } from '../../../inbox/unread-badge';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';

const meta = {
  title: 'Account/Inbox/Notice List',
  id: 'patterns-account-inbox',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The real Inbox components with controlled page IO for pagination recovery and an illustrative long-content DTO for wrapping review. Recovery states reuse the existing mixed native-shaped fixture through readInboxPage. No native proof is claimed. Review the same IDs with phone390/desktop1280, locale and theme globals.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function Example({ fixture }: { fixture: string }) {
  return (
    <PatternStory visitor="Signed In" path={`/inbox?fixture=${fixture}`}>
      <InboxPageView content={inboxContent} />
    </PatternStory>
  );
}

const secondCursor = 'opaque.signed+second/cursor==';
const thirdCursor = 'opaque.signed+third/cursor==';
const fourthCursor = 'opaque.signed+fourth/cursor==';

function PaginationExample({ denied = false }: { denied?: boolean }) {
  const loadPage = useMemo(() => {
    let attempts = 0;
    return async (query: InboxPageQuery): Promise<InboxPage> => {
      if (query.kind) return readInboxPage({ data: query });
      const cursor = query.cursor;
      if (cursor === secondCursor) {
        attempts++;
        if (denied) return { signedIn: true, state: 'unavailable', failure: { status: 403, code: 'forbidden' } };
        if (attempts === 1)
          return {
            signedIn: true,
            state: 'preparing',
            failure: { status: 503, code: 'dependency_unavailable', retryable: true },
          };
      }
      const page = await readInboxPage({ data: { selection: query.selection } });
      if (!page.signedIn || page.state !== 'ready') return page;
      if (cursor === thirdCursor) return readyInboxPage([], fourthCursor, page.viewer.accountId, query.selection);
      if (cursor === undefined)
        return readyInboxPage(page.items.slice(0, 1), secondCursor, page.viewer.accountId, query.selection);
      if (cursor === secondCursor)
        return readyInboxPage(page.items.slice(0, 2), thirdCursor, page.viewer.accountId, query.selection);
      await expect(cursor).toBe(fourthCursor);
      return readyInboxPage(page.items.slice(1), null, page.viewer.accountId, query.selection);
    };
  }, [denied]);
  return (
    <PatternStory visitor="Signed In" path="/inbox?fixture=mixed">
      <InboxPageView loadPage={loadPage} content={inboxContent} />
    </PatternStory>
  );
}

export const PaginationRecovery: Story = {
  render: () => <PaginationExample />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = within(await view.findByRole('list'));
    const title = list.getByRole('heading', { level: 2 }).textContent!;
    const original = list.getByRole('link', { name: (name) => name.startsWith(title) });
    const href = original.getAttribute('href');
    const loadMore = await view.findByRole('button', { name: m.inbox_next_page() });
    await waitFor(() => expect(loadMore).toBeEnabled());
    await userEvent.click(loadMore);
    await view.findByText(m.inbox_page_retry_hint());
    await expect(list.getAllByRole('listitem')).toHaveLength(1);
    await expect(original).toHaveAttribute('href', href);
    original.focus();
    await expect(original).toHaveFocus();
    await expect(view.queryByRole('button', { name: m.inbox_next_page() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.inbox_retry() }));
    await waitFor(() => expect(list.getAllByRole('listitem')).toHaveLength(2));
    await expect(view.queryByText(m.inbox_page_retry_hint())).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.inbox_next_page() }));
    await view.findByText(m.inbox_selection_sparse());
    await expect(view.queryByRole('list')).toBeNull();
    await expect(view.queryByText(m.inbox_empty())).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.inbox_next_page() }));
    const replaced = within(await view.findByRole('list'));
    await waitFor(() => expect(replaced.getAllByRole('listitem')).toHaveLength(2));
    await expect(view.queryByRole('button', { name: m.inbox_next_page() })).toBeNull();
    await expect(replaced.getAllByRole('listitem').map((row) => row.getAttribute('data-notice-id'))).toEqual([
      '01a17a3b-0884-721b-91ef-d7ffd7bb5802',
      '01a17a3b-0884-721b-91ef-d7ffd7bb5803',
    ]);
  },
};

export const PaginationDenied: Story = {
  render: () => <PaginationExample denied />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('list');
    const loadMore = await view.findByRole('button', { name: m.inbox_next_page() });
    await waitFor(() => expect(loadMore).toBeEnabled());
    await userEvent.click(loadMore);
    const status = (await view.findByText(m.inbox_read_denied())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '403');
    await expect(status).toHaveAttribute('data-response-code', 'forbidden');
    await expect(view.queryByRole('list')).toBeNull();
    await expect(view.queryByRole('link', { name: m.inbox_notification_preferences() })).toBeVisible();
    await expect(view.queryByText(m.inbox_empty())).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.inbox_retry() }));
    await expect(status).toHaveAttribute('data-response-status', '403');
    await expect(view.queryByRole('list')).toBeNull();
  },
};

const unreadContinuationCursor = 'opaque.signed+unread-filter/cursor==';
const emptyContinuationCursor = 'opaque.signed+all-empty/cursor==';
const emptyRetryCursor = 'opaque.signed+all-empty-retry/cursor==';

function EmptyFilterContinuationCase({ mode }: { mode: 'unread' | 'all-empty' }) {
  const [requestedCursors, setRequestedCursors] = useState<Array<string | null>>([]);
  const loadPage = useMemo(() => {
    let continuationAttempts = 0;
    return async (query: InboxPageQuery): Promise<InboxPage> => {
      await Promise.resolve();
      if (query.kind) return readInboxPage({ data: query });
      const cursor = query.cursor;
      setRequestedCursors((current) => [...current, cursor ?? null]);
      if (mode === 'unread' && cursor === unreadContinuationCursor && continuationAttempts++ === 0)
        return {
          signedIn: true,
          state: 'unavailable',
          failure: { status: 503, code: 'dependency_unavailable', retryable: true },
        };
      if (mode === 'all-empty' && cursor === emptyRetryCursor && continuationAttempts++ === 0)
        return {
          signedIn: true,
          state: 'unavailable',
          failure: { status: 503, code: 'dependency_unavailable', retryable: true },
        };

      const source = await readInboxPage({ data: { selection: query.selection } });
      if (!source.signedIn || source.state !== 'ready') return source;
      const accountId = source.viewer.accountId;
      if (cursor === undefined) {
        return query.selection === 'unread' || mode === 'all-empty'
          ? readyInboxPage(
              [],
              query.selection === 'unread' ? unreadContinuationCursor : emptyContinuationCursor,
              accountId,
              query.selection,
            )
          : readyInboxPage(
              source.items.slice(0, 1).map((item) => ({ ...item, unread: false })),
              unreadContinuationCursor,
              accountId,
              query.selection,
            );
      }
      if (mode === 'all-empty' && cursor === emptyContinuationCursor)
        return readyInboxPage([], emptyRetryCursor, accountId, query.selection);

      await expect(cursor).toBe(mode === 'unread' ? unreadContinuationCursor : emptyRetryCursor);
      return query.selection === 'unread'
        ? readyInboxPage([], null, accountId, query.selection)
        : readyInboxPage(source.items.slice(1, 2), null, accountId, query.selection);
    };
  }, [mode]);

  return (
    <section
      data-inbox-case={mode}
      data-requested-cursors={JSON.stringify(requestedCursors)}
      className="border-b border-border px-4 py-6 last:border-b-0 sm:px-6"
    >
      <h2 className="mb-3 font-display text-xl font-semibold">
        {mode === 'unread' ? 'Unread filter recovery' : 'All-empty continuation'}
      </h2>
      <PatternStory visitor="Signed In" path="/inbox?fixture=mixed">
        <InboxPageView loadPage={loadPage} content={inboxContent} />
      </PatternStory>
    </section>
  );
}

function EmptyFilterContinuationExample() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <EmptyFilterContinuationCase mode="unread" />
      <EmptyFilterContinuationCase mode="all-empty" />
    </div>
  );
}

export const EmptyFilterContinuationRecovery: Story = {
  render: () => <EmptyFilterContinuationExample />,
  play: async ({ canvasElement }) => {
    const unreadSection = canvasElement.querySelector<HTMLElement>('[data-inbox-case="unread"]')!;
    const unread = within(unreadSection);
    await unread.findByRole('list');
    await waitFor(() => expect(unreadSection.dataset.requestedCursors).toBe('[null]'));
    const originalList = within(unread.getByRole('list'));
    const originalId = originalList.getByRole('listitem').getAttribute('data-notice-id');
    await expect(originalId).not.toBeNull();

    await userEvent.click(unread.getByRole('button', { name: m.inbox_triage_filter_unread() }));
    await unread.findByText(m.inbox_triage_no_unread_loaded());
    await unread.findByText(m.inbox_triage_older_pages());
    await expect(unread.queryByText(m.inbox_empty())).toBeNull();
    await expect(unread.queryByRole('button', { name: m.inbox_triage_mark() })).toBeNull();
    await expect(unreadSection.dataset.requestedCursors).toBe('[null,null]');

    await userEvent.click(unread.getByRole('button', { name: m.inbox_next_page() }));
    await unread.findByText(m.inbox_unavailable());
    await expect(unreadSection.dataset.requestedCursors).toBe(JSON.stringify([null, null, unreadContinuationCursor]));
    await unread.findByText(m.inbox_triage_older_pages());
    await expect(unread.queryByText(m.inbox_empty())).toBeNull();
    await expect(unread.queryByRole('button', { name: m.inbox_next_page() })).toBeNull();
    await expect(unread.getByRole('button', { name: m.inbox_start_first_page() })).toBeEnabled();
    await userEvent.click(unread.getByRole('button', { name: m.inbox_retry() }));
    await waitFor(() => expect(unread.queryByText(m.inbox_triage_older_pages())).toBeNull());
    await expect(unreadSection.dataset.requestedCursors).toBe(
      JSON.stringify([null, null, unreadContinuationCursor, unreadContinuationCursor]),
    );
    await expect(unread.queryByText(m.inbox_empty())).toBeNull();
    await userEvent.click(unread.getByRole('button', { name: m.inbox_triage_filter_all() }));
    const recoveredRows = within(await unread.findByRole('list')).getAllByRole('listitem');
    await expect(recoveredRows).toHaveLength(1);
    await expect(recoveredRows[0]!).toHaveAttribute('data-notice-id', originalId!);
    await expect(unread.queryByRole('button', { name: m.inbox_triage_mark() })).toBeNull();

    const emptySection = canvasElement.querySelector<HTMLElement>('[data-inbox-case="all-empty"]')!;
    const empty = within(emptySection);
    await empty.findByText(m.inbox_triage_no_loaded());
    await empty.findByText(m.inbox_triage_older_pages());
    await expect(empty.queryByText(m.inbox_empty())).toBeNull();
    await waitFor(() => expect(emptySection.dataset.requestedCursors).toBe('[null]'));
    await userEvent.click(empty.getByRole('button', { name: m.inbox_next_page() }));
    await waitFor(() =>
      expect(emptySection.dataset.requestedCursors).toBe(JSON.stringify([null, emptyContinuationCursor])),
    );
    await expect(empty.queryByText(m.inbox_empty())).toBeNull();
    await expect(empty.queryByRole('list')).toBeNull();
    await empty.findByRole('button', { name: m.inbox_previous_page() });
    const continueEmpty = await empty.findByRole('button', { name: m.inbox_next_page() });
    await userEvent.click(continueEmpty);
    await empty.findByText(m.inbox_unavailable());
    await waitFor(() =>
      expect(emptySection.dataset.requestedCursors).toBe(
        JSON.stringify([null, emptyContinuationCursor, emptyRetryCursor]),
      ),
    );
    await empty.findByText(m.inbox_triage_no_loaded());
    await empty.findByText(m.inbox_triage_older_pages());
    await expect(empty.queryByText(m.inbox_empty())).toBeNull();
    await expect(empty.queryByRole('button', { name: m.inbox_next_page() })).toBeNull();
    await expect(empty.getByRole('button', { name: m.inbox_retry() })).toBeEnabled();
    await userEvent.click(empty.getByRole('button', { name: m.inbox_retry() }));
    await waitFor(() =>
      expect(emptySection.dataset.requestedCursors).toBe(
        JSON.stringify([null, emptyContinuationCursor, emptyRetryCursor, emptyRetryCursor]),
      ),
    );
    await waitFor(() => expect(empty.queryByText(m.inbox_unavailable())).toBeNull());
    const recoveredList = within(await empty.findByRole('list'));
    await expect(recoveredList.getAllByRole('listitem')).toHaveLength(1);
    await expect(empty.queryByText(m.inbox_empty())).toBeNull();
    await expect(empty.queryByText(m.inbox_triage_marked())).toBeNull();
  },
};

export const NativeRows: Story = {
  render: () => <Example fixture="mixed" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = within(await view.findByRole('list', { name: m.inbox_heading() }));
    await expect(list.getAllByRole('listitem')).toHaveLength(3);
    const first = list.getByRole('link', { name: (name) => name.startsWith(recordedThread.thread.title) });
    const { id, title } = recordedThread.thread;
    await expect(first).toHaveAttribute(
      'href',
      inboxContent.threadHref(getLocale(), { id, title, postId: recordedReply.id }),
    );
    view.getByRole('button', { name: m.inbox_triage_mark() }).focus();
    await userEvent.tab();
    await expect(first).toHaveFocus();
  },
};

// Illustrative current resolved DTO only: no session, transport, new fixture world or native recording.
const illustrativeLongContent: Pick<ResolvedInboxPage, 'items' | 'next'> = {
  items: [
    {
      id: 'illustrative-long-token',
      kind: 'reply',
      actorId: 'illustrative-author',
      threadId: 'illustrative-thread',
      postId: 'illustrative-long-token',
      decisionId: null,
      reportId: null,
      actorName: 'IllustrativePublicNameWithoutSpaces'.repeat(2),
      unread: true,
      createdAt: '2026-10-29T10:00:00.000Z',
      text: `https://example.invalid/${'LongUnbrokenInboxToken'.repeat(12)}`,
      href: '/threads/illustrative-thread#illustrative-long-token',
      unavailable: false,
    },
    {
      id: 'illustrative-cjk',
      kind: 'mention',
      actorId: 'illustrative-cjk-author',
      threadId: 'illustrative-thread',
      postId: 'illustrative-cjk',
      decisionId: null,
      reportId: null,
      actorName: 'Illustrative CJK reader',
      unread: false,
      createdAt: '2026-10-28T10:00:00.000Z',
      text: '這是一段用於檢查收件匣換行的示例文字。これは受信トレイの折り返しを確認するための例文です。'.repeat(3),
      href: '/threads/illustrative-thread#illustrative-cjk',
      unavailable: false,
    },
    {
      id: 'illustrative-long-paragraph',
      kind: 'reply',
      actorId: 'illustrative-reader',
      threadId: 'illustrative-thread',
      postId: 'illustrative-long-paragraph',
      decisionId: null,
      reportId: null,
      actorName: 'Illustrative reader with a long public name containing ordinary spaces',
      unread: false,
      createdAt: '2026-10-27T10:00:00.000Z',
      text: 'An illustrative reply keeps its complete explanation visible as the notice grows across several lines. Each sentence should remain easy to read on a phone and on a wider screen, with the author, notification kind and date following the complete message.',
      href: '/threads/illustrative-thread#illustrative-long-paragraph',
      unavailable: false,
    },
  ],
  next: null,
};

export const LongContent: Story = {
  render: () => (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-semibold tracking-tight">{m.inbox_heading()}</h1>
      <InboxRows page={illustrativeLongContent} content={inboxContent} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const list = within(await within(canvasElement).findByRole('list'));
    const rows = list.getAllByRole('listitem');
    await expect(rows).toHaveLength(illustrativeLongContent.items.length);
    for (const [index, row] of rows.entries()) {
      const item = illustrativeLongContent.items[index]!;
      const text = within(row).getByRole('heading', { level: 2 });
      const byline = row.querySelector('[data-notice-byline]')!;
      await expect(text.textContent).toBe(item.text);
      await expect(byline).toHaveTextContent(item.actorName!);
      for (const block of [text, byline.parentElement!]) {
        await expect(block.scrollWidth).toBeLessThanOrEqual(block.clientWidth);
      }
      const link = within(row).getByRole('link', { name: (name) => name.includes(item.text) });
      await expect(link).toHaveAttribute('href', item.href);
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      await expect(link.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
      link.focus();
      await expect(link).toHaveFocus();
    }
    const viewport = canvasElement.ownerDocument.documentElement;
    await expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.clientWidth);
  },
};

export const Empty: Story = {
  tags: ['!dev'],
  parameters: {
    docs: {
      description: { story: 'The current example is [Inbox Page, Empty](?path=/story/pages-account-inbox--empty).' },
    },
  },
  render: () => <Example fixture="empty" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.inbox_empty());
  },
};
export const DependencyUnavailable: Story = {
  render: () => <Example fixture="unavailable-operation" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.inbox_retry() }));
    await view.findByText(m.inbox_unavailable());
    await expect(view.queryByText(m.inbox_empty())).toBeNull();
  },
};
export const HiddenTarget: Story = {
  render: () => <Example fixture="unavailable" />,
  play: async ({ canvasElement }) => {
    const list = within(await within(canvasElement).findByRole('list'));
    const heading = await list.findByRole('heading', { name: m.inbox_kind_moderation(), level: 2 });
    const link = list.getByRole('link', { name: (name) => name.startsWith(heading.textContent!) });
    await expect(link).toHaveAttribute(
      'href',
      `/${getLocale()}/moderation/decisions/01a17a3b-0884-721b-91ef-d7ffd7bb58f5`,
    );
  },
};
export const UnreadUnavailable: Story = {
  render: () => (
    <div className="p-4">
      <a href="#inbox-preview" className="inline-flex items-center gap-3">
        {m.inbox_heading()}
        <UnreadBadgeView data={{ signedIn: true, state: 'unavailable', failure: { status: 503 } }} />
      </a>
      <div id="inbox-preview">
        <Example fixture="mixed" />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByRole('img', { name: m.inbox_unread_unavailable() })).toBeEmptyDOMElement();
    await userEvent.click(view.getByRole('link', { name: new RegExp(m.inbox_heading()) }));
    await view.findByRole('list');
  },
};

export const ModeratorResponse: Story = {
  render: () => <Example fixture="report-moderator" />,
  play: async ({ canvasElement }) => {
    const list = within(await within(canvasElement).findByRole('list'));
    const heading = await list.findByRole('heading', { name: m.inbox_notice_report_actioned(), level: 2 });
    const link = list.getByRole('link', { name: (name) => name.startsWith(heading.textContent!) });
    await expect(link).toHaveAttribute(
      'href',
      `/${getLocale()}/moderation/reports/01a17a3b-0884-721b-91ef-d7ffd7bb58f3`,
    );
    await expect(list.queryByText('Repeated advertising in this discussion.')).toBeNull();
  },
};

const reply = {
  id: 'reading-group-reply',
  kind: 'reply',
  actorId: 'mira',
  actorName: 'Mira Okabe',
  createdAt: '2026-10-29T09:45:00.000Z',
  threadId: 'reading-group',
  postId: 'next-meeting',
  decisionId: null,
  reportId: null,
  unread: true,
  summary: 'replied in a discussion',
  text: 'replied in a discussion',
  context: 'Which translation should we read together?',
  href: '/threads/reading-group#next-meeting',
  unavailable: false,
} satisfies ResolvedInboxPage['items'][number];

export const RowAnnouncements: Story = {
  render: () => <InboxRows page={{ items: [reply], next: null }} content={inboxContent} />,
  play: async ({ canvasElement }) => {
    const row = within(await within(canvasElement).findByRole('listitem'));
    const link = row.getByRole('link', {
      name: (name) =>
        [m.inbox_notice_reply_summary(), reply.actorName, reply.context, m.inbox_notice_unread()].every((part) =>
          name.includes(part),
        ),
    });
    await expect(link).toHaveAttribute('href', reply.href);
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(link.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
  },
};

export const UnavailableRowAnnouncement: Story = {
  render: () => (
    <InboxRows page={{ items: [{ ...reply, unavailable: true, unread: false }], next: null }} content={inboxContent} />
  ),
  play: async ({ canvasElement }) => {
    const item = await within(canvasElement).findByRole('listitem');
    const row = within(item);
    await expect(row.queryByRole('link')).toBeNull();
    await expect(row.getByRole('heading', { name: m.inbox_unavailable_item() })).toBeVisible();
    await expect(row.getByText(m.inbox_notice_read())).toBeVisible();
    await expect(item).not.toHaveTextContent(reply.actorName);
    await expect(item).not.toHaveTextContent(reply.context);
  },
};

// Different handles separate the namesakes. Two deliveries from the same sender need a date.
const similarSenders = [
  ['01a17a3a-20f5-72aa-9f14-f4cc56678188', 'Rae Reader', 'rae_east', '2026-10-29'],
  ['01a17a3a-20f5-72aa-9f14-f4cc56678189', 'Rae Reader', 'rae_west', '2026-10-29'],
  ['01a17a3a-20f5-72aa-9f14-f4cc56678190', '', 'library_mail', '2026-10-28'],
  ['01a17a3a-20f5-72aa-9f14-f4cc56678190', '', 'library_mail', '2026-10-27'],
] as const;

export const SimilarSenders: Story = {
  render: () => {
    const items = similarSenders.map(([accountId, displayName, handle, date], index) => ({
      ...reply,
      createdAt: date + 'T09:45:00.000Z',
      id: `library-reply-${index}`,
      actorId: accountId,
      actor: {
        state: 'available' as const,
        accountId,
        displayName,
        handle,
        automated: false,
        avatarUrl: null,
        avatar:
          index === 0
            ? { ...subject.summary.cover, variants: [{ format: 'webp' as const, width: 320 }], credit: null }
            : null,
      },
      postId: `reply-${index}`,
      href: `/threads/reading-group#reply-${index}`,
    }));
    return (
      <main className="mx-auto max-w-3xl px-3 py-8">
        <h1 className="text-2xl font-semibold">{m.inbox_heading()}</h1>
        <InboxRows page={{ items, next: null }} content={inboxContent} />
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const rows = view.getAllByRole('listitem');
    for (const [index, [, , handle]] of similarSenders.entries()) {
      const row = within(rows[index]!);
      const link = row.getByRole('link', { name: (name) => name.includes(`@${handle}`) });
      await expect(link).toHaveAttribute('href', `/threads/reading-group#reply-${index}`);
      await expect(row.getByText(`@${handle}`)).toBeVisible();
    }
    const dates = rows.slice(2).map((row) => row.querySelector('time')!.textContent);
    await expect(dates[0]).not.toBe(dates[1]);
    await expect(view.queryByText(reply.actorName)).toBeNull();
  },
};

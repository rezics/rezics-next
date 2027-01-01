import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { messagingSearch } from '../../../messaging/address';
import type { Conversation, Message, MessagingPort, Recipient } from '../../../messaging/model';
import { chooseSelectOptionByName } from '../../support/select-option';
import { MessagingWorkspace } from '../../../messaging/page';
import { PresencePreview } from '../../../presence';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const meta = {
  title: 'Account/Messaging/Messages',
  id: 'pages-account-messaging',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The routed Messages workspace with isolated, illustrative messaging contract responses.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Scenario =
  | 'populated'
  | 'paged'
  | 'history'
  | 'long-history'
  | 'speakers'
  | 'speaker-lost'
  | 'empty'
  | 'unavailable'
  | 'closed'
  | 'lost-response'
  | 'lost-request'
  | 'direct-race';

const amber = { accountId: '01930000-0000-7001-8000-000000000001', name: 'Amber', handle: 'amber' };
const muna = { accountId: '01930000-0000-7001-8000-000000000002', name: 'Muna', handle: 'muna' };
const sonja = { accountId: '01930000-0000-7001-8000-000000000003', name: 'Sonja', handle: 'sonja' };
const sam = { accountId: '01930000-0000-7001-8000-000000000004', name: 'Sam Rivera', handle: 'sam-rivera' };
const sameName = { accountId: '01930000-0000-7001-8000-000000000006', name: 'Sam Rivera', handle: 'sam-reads' };
const newContact = { accountId: '01930000-0000-7001-8000-000000000007', name: 'Sam Rivera', handle: 'sam-notes' };
const sameNameId = '01930000-0000-7002-8000-000000000008';
const sol = { accountId: '01930000-0000-7001-8000-000000000005', name: 'Sol', handle: 'sol' };
const freshId = '01930000-0000-7002-8000-000000000009';
const incomingId = '01930000-0000-7002-8000-000000000001';
const outgoingId = '01930000-0000-7002-8000-000000000002';
const groupId = '01930000-0000-7002-8000-000000000003';
const directId = '01930000-0000-7002-8000-000000000004';
const directMembership = '01930000-0000-7003-8000-000000000004';
const archivedId = '01930000-0000-7002-8000-000000000005';
const withdrawnId = '01930000-0000-7002-8000-000000000006';
const directDestinations = new Map([
  [muna.accountId, incomingId],
  [sol.accountId, outgoingId],
  [sonja.accountId, directId],
  [sam.accountId, archivedId],
  [sameName.accountId, sameNameId],
  [newContact.accountId, freshId],
]);
const directMessage = 'Do you have a copy of the original Japanese edition?';
const at = '2026-12-01T11:00:00Z';
const requestBody = 'Can we talk about the reading notes?';
const groupMessage = 'Let’s start with chapter three.';
const retryBody = 'I have a few more notes.';
const invitationTitle = 'Tuesday readers — translators and librarians · 冬の読書会';
const openingNote = 'Welcome to Tuesday readers. Which translation should we compare first?';
const readingDraft = 'I can bring the bilingual edition.';

// Keep only the newest messages in the fixture. Generate each requested slice of the reading group's notes.
function readingPage(before: string | null, recent: Message[]) {
  const count = 253;
  const offset = Number(before);
  if (!Number.isInteger(offset) || offset < 0 || offset >= count || offset % 50) return null;
  const end = Math.min(offset + 50, count);
  const items = Array.from({ length: end - offset }, (_, i): Message => {
    const index = offset + i;
    const message = recent[index];
    if (message) return message;
    const page = count - index;
    return {
      id: `reading-note-${index}`,
      senderAccountId: index % 2 ? sonja.accountId : amber.accountId,
      body:
        page === 1
          ? openingNote
          : `Page ${page} — ${index % 2 ? 'Compare the translation in the paperback.' : 'Read the last paragraph aloud.'}`,
      createdAt: new Date(Date.parse('2026-11-30T09:10:00Z') - index * 60_000).toISOString(),
    };
  });
  return { items, next: end < count ? String(end) : null };
}

function meetingHistory(): Message[] {
  const entries: [string, Recipient, string][] = [
    ['latest-message', sonja, groupMessage],
    ['reading', sameName, 'Friday at 4 works for the reading.'],
    ['delivery', sam, 'Friday at 4 was the delivery time.'],
    ['question', amber, 'Did we agree on Friday at 4?'],
    ['former', sol, 'The calendar still says Friday at 4.'],
    ['room', sameName, 'I can reserve the room for Friday at 4.'],
    ['note', muna, 'I marked the passage in my copy.'],
    ['note-copy', newContact, 'My edition starts a page earlier.'],
  ];
  return Array.from({ length: 50 }, (_, index) => {
    const [id, author, body]: [string, Recipient, string] = entries[index] ?? [
      `page-${index}`,
      index % 2 ? sonja : amber,
      `Page ${52 - index}, paragraph ${1 + (index % 3)} — ${index % 2 ? 'Check the translation.' : 'Read this part aloud.'}`,
    ];
    return {
      id,
      senderAccountId: author.accountId,
      body,
      createdAt: new Date(Date.parse(at) - index * 60_000).toISOString(),
    };
  });
}

let delayedPage: ReturnType<typeof Promise.withResolvers<void>> | undefined;

function fixture(scenario: Scenario): MessagingPort {
  const meeting = scenario === 'speakers' || scenario === 'speaker-lost';
  let olderRequested = false;
  let unavailable = scenario === 'unavailable';
  let loseDecline = scenario === 'lost-response';
  let racing = scenario === 'direct-race';
  let failedSend: string | undefined;
  let started: { key: string; body: string } | undefined;
  const threads: Conversation[] =
    scenario !== 'empty' && scenario !== 'closed' && scenario !== 'unavailable'
      ? [
          {
            id: incomingId,
            membershipId: '01930000-0000-7003-8000-000000000001',
            canSend: false,
            canReadHistory: false,
            kind: 'direct',
            title: muna.name,
            peerHandle: muna.handle,
            membership: 'invited',
            ownerAccountId: null,
            updatedAt: at,
            unreadCount: 0,
            readThroughMessageId: null,
            requestBody,
            members: [
              { ...amber, membership: 'invited' },
              { ...muna, membership: 'active' },
            ],
          },
          {
            id: outgoingId,
            membershipId: '01930000-0000-7003-8000-000000000002',
            canSend: false,
            canReadHistory: false,
            kind: 'direct',
            title: sol.name,
            peerHandle: sol.handle,
            membership: 'requested',
            ownerAccountId: null,
            updatedAt: at,
            unreadCount: 0,
            readThroughMessageId: null,
            requestBody: 'Shall we compare translations?',
          },
          {
            id: groupId,
            membershipId: '01930000-0000-7003-8000-000000000003',
            canSend: true,
            canReadHistory: true,
            kind: 'group',
            title: 'Tuesday readers',
            preview: groupMessage,
            membership: 'active',
            ownerAccountId: amber.accountId,
            updatedAt: at,
            unreadCount: 1,
            readThroughMessageId: null,
            members: [
              { ...amber, membership: 'active' },
              { ...sonja, membership: 'active' },
              { ...sam, membership: meeting ? 'active' : 'invited' },
              { ...sameName, membership: 'active' },
            ],
          },
          {
            id: directId,
            membershipId: directMembership,
            canSend: true,
            canReadHistory: true,
            kind: 'direct',
            title: sonja.name,
            peerHandle: sonja.handle,
            membership: 'active',
            ownerAccountId: null,
            updatedAt: '2026-11-30T13:20:00Z',
            unreadCount: 1,
            readThroughMessageId: null,
            preview: directMessage,
            members: [
              { ...amber, membership: 'active' },
              { ...sonja, membership: 'active' },
            ],
          },
          {
            id: sameNameId,
            membershipId: '01930000-0000-7003-8000-000000000008',
            canSend: true,
            canReadHistory: true,
            kind: 'direct',
            title: sameName.name,
            peerHandle: sameName.handle,
            membership: 'active',
            ownerAccountId: null,
            updatedAt: '2026-11-25T19:30:00Z',
            unreadCount: 0,
            readThroughMessageId: 'reading-list',
            preview: 'The library has the new translation.',
            members: [
              { ...amber, membership: 'active' },
              { ...sameName, membership: 'active' },
            ],
          },
          {
            id: archivedId,
            membershipId: '01930000-0000-7003-8000-000000000005',
            canSend: false,
            canReadHistory: true,
            kind: 'direct',
            title: sam.name,
            peerHandle: sam.handle,
            membership: 'active',
            ownerAccountId: null,
            updatedAt: '2026-11-21T10:30:00Z',
            unreadCount: 0,
            readThroughMessageId: 'final-message',
            members: [{ ...amber, membership: 'active' }],
          },
        ]
      : [];
  if (scenario === 'paged') {
    threads.push({
      id: '01930000-0000-7002-8000-000000000007',
      membershipId: '01930000-0000-7003-8000-000000000007',
      title: invitationTitle,
      kind: 'group',
      membership: 'invited',
      ownerAccountId: sonja.accountId,
      updatedAt: '2026-11-20T09:30:00Z',
      unreadCount: 0,
      readThroughMessageId: null,
      canSend: false,
      canReadHistory: false,
    });
  }
  const history = new Map<string, Message[]>([
    [
      directId,
      [
        {
          id: 'direct-message',
          senderAccountId: sonja.accountId,
          body: directMessage,
          createdAt: '2026-11-30T13:20:00Z',
        },
      ],
    ],
    [
      sameNameId,
      [
        {
          id: 'reading-list',
          senderAccountId: sameName.accountId,
          body: 'The library has the new translation.',
          createdAt: '2026-11-25T19:30:00Z',
        },
      ],
    ],
    [
      archivedId,
      [
        {
          id: 'final-message',
          senderAccountId: amber.accountId,
          body: 'See you at the winter meeting.',
          createdAt: '2026-11-21T10:30:00Z',
        },
      ],
    ],
    [incomingId, [{ id: 'first-message', senderAccountId: muna.accountId, body: requestBody, createdAt: at }]],
    [
      groupId,
      [
        { id: 'latest-message', senderAccountId: sonja.accountId, body: groupMessage, createdAt: at },
        {
          id: 'long-message',
          senderAccountId: amber.accountId,
          body: 'I saved a few passages to compare after we’ve all read the chapter. One is near the beginning and the other is at the end, when the narrator changes their mind.',
          createdAt: '2026-11-30T11:00:00Z',
        },
        {
          id: 'notes',
          senderAccountId: sonja.accountId,
          body: 'Did anyone else notice the change of narrator? I marked 第十七章 in the margin, just where the letter ends. In the paperback the new voice starts on a fresh page. In the bilingual edition there’s only a blank line. Which version should we read aloud?',
          createdAt: '2026-11-30T09:10:00Z',
        },
      ],
    ],
  ]);
  const read = (id: string) => threads.find((thread) => thread.id === id);
  if (scenario === 'long-history') {
    const group = read(groupId)!;
    group.unreadCount = 0;
    group.readThroughMessageId = 'latest-message';
  }
  if (meeting) {
    const meetingGroup = read(groupId)!;
    meetingGroup.members = [
      ...meetingGroup.members!,
      { accountId: muna.accountId, name: 'Alex', membership: 'active' },
      { accountId: newContact.accountId, name: 'Alex', membership: 'active' },
    ];
    history.set(groupId, meetingHistory());
  }
  return {
    async list(cursor) {
      if (scenario === 'closed') return { kind: 'closed' };
      if (unavailable) {
        unavailable = false;
        return { kind: 'unavailable' };
      }
      const paged = scenario === 'paged';
      if (paged && cursor === 'older-gap' && delayedPage) await delayedPage.promise;
      if (paged && cursor !== null && cursor !== 'older-chats' && cursor !== 'older-gap') return { kind: 'invalid' };
      const visible = racing ? threads.filter((thread) => thread.id !== directId) : threads;
      const rows = !paged ? visible : cursor === 'older-gap' ? [] : cursor ? visible.slice(3) : visible.slice(0, 3);
      const directory = rows.map(({ members: _members, requestBody: _body, ...row }) => row);
      return {
        kind: 'ready',
        data: {
          items: structuredClone(directory),
          next: !paged ? null : !cursor ? 'older-gap' : cursor === 'older-gap' ? 'older-chats' : null,
          viewerAccountId: amber.accountId,
        },
      };
    },
    async conversation(id) {
      const thread = read(id);
      if (thread && id === groupId && scenario === 'speaker-lost' && olderRequested) {
        // The next ordinary detail refresh no longer discloses this speaker.
        return {
          kind: 'ready',
          data: {
            ...structuredClone(thread),
            members: thread.members!.filter((member) => member.accountId !== sameName.accountId),
          },
        };
      }
      return thread ? { kind: 'ready', data: structuredClone(thread) } : { kind: 'denied' };
    },
    async direct(accountId) {
      if (racing && accountId === sonja.accountId) return { kind: 'ready', data: null };
      const id = directDestinations.get(accountId);
      const found = id && read(id);
      return {
        kind: 'ready',
        data: found ? { id: found.id, membership: found.membership, canSend: found.canSend } : null,
      };
    },
    async history(id, before) {
      if (read(id)?.membership !== 'active') return { kind: 'denied' };
      const items = [...(history.get(id) ?? [])];
      if (scenario === 'long-history' && id === groupId) {
        const data = readingPage(before, items);
        return data ? { kind: 'ready', data } : { kind: 'invalid' };
      }
      if (meeting && id === groupId) {
        if (before === null) return { kind: 'ready', data: { items, next: 'earlier-notes' } };
        if (before !== 'earlier-notes') return { kind: 'invalid' };
        olderRequested = true;
        return {
          kind: 'ready',
          data: {
            items: [
              { id: 'deleted', senderAccountId: null, body: null, createdAt: null },
              {
                id: 'proposal',
                senderAccountId: sameName.accountId,
                body: 'Friday at 4 or Saturday morning?',
                createdAt: '2026-11-30T09:00:00Z',
              },
            ],
            next: null,
          },
        };
      }
      if (scenario !== 'history' || id !== groupId) return { kind: 'ready', data: { items, next: null } };
      if (before === null) return { kind: 'ready', data: { items, next: 'previous-meeting' } };
      if (before !== 'previous-meeting') return { kind: 'invalid' };
      return {
        kind: 'ready',
        data: {
          items: [
            { id: 'removed', senderAccountId: null, body: null, createdAt: null },
            {
              id: 'meeting-room',
              senderAccountId: sonja.accountId,
              body: 'The library just confirmed our usual room. We can stay until eight this time.',
              createdAt: '2026-11-27T12:00:00Z',
            },
            {
              id: 'editions',
              senderAccountId: amber.accountId,
              body: 'I’ll bring both editions. The station scene starts on page 37 in the paperback.',
              createdAt: '2026-11-26T16:20:00Z',
            },
            {
              id: 'station',
              senderAccountId: sonja.accountId,
              body: 'Yes, let’s read the station scene aloud. The last sentence sounds different in my translation.',
              createdAt: '2026-11-24T10:00:00Z',
            },
            {
              id: 'reading-plan',
              senderAccountId: sonja.accountId,
              body: 'Chapter one sets the scene. Should we read chapter two together on Tuesday?',
              createdAt: '2026-11-23T18:00:00Z',
            },
          ],
          next: null,
        },
      };
    },
    async recipient(target) {
      const selected = [amber, muna, sonja, sam, sol, sameName, newContact].find((account) =>
        'handle' in target ? account.handle === target.handle : account.accountId === target.accountId,
      );
      return selected ? { kind: 'ready', data: selected } : { kind: 'denied' };
    },
    async command(command) {
      if (racing && command.kind === 'start-direct' && command.accountId === sonja.accountId) {
        racing = false;
        return { kind: 'ready', data: { conversationId: directId, firstMessageRecorded: false } };
      }
      if (command.kind === 'start-direct' && command.accountId === newContact.accountId) {
        if (started) {
          if (command.clientMessageId !== started.key || command.body !== started.body || !read(freshId)) {
            return { kind: 'invalid' };
          }
        } else {
          started = { key: command.clientMessageId, body: command.body };
          threads.unshift({
            id: freshId,
            membershipId: '01930000-0000-7003-8000-000000000009',
            kind: 'direct',
            title: newContact.name,
            peerHandle: newContact.handle,
            canSend: false,
            canReadHistory: false,
            membership: 'requested',
            ownerAccountId: null,
            updatedAt: at,
            unreadCount: 0,
            readThroughMessageId: null,
            requestBody: command.body,
          });
          if (scenario === 'lost-request') return { kind: 'unavailable' };
        }
        return { kind: 'ready', data: { conversationId: freshId, firstMessageRecorded: true } };
      }
      if (!('conversationId' in command)) return { kind: 'invalid' };
      const thread = read(command.conversationId);
      if (!thread) return { kind: 'denied' };
      if (command.kind === 'reject' && loseDecline) {
        loseDecline = false;
        return { kind: 'unavailable' };
      }
      switch (command.kind) {
        case 'accept':
          thread.membership = 'active';
          thread.canSend = true;
          thread.canReadHistory = true;
          thread.requestBody = null;
          thread.members = thread.members?.map((member) => ({ ...member, membership: 'active' })) ?? [];
          break;
        case 'reject':
        case 'leave':
          threads.splice(threads.indexOf(thread), 1);
          if (scenario === 'lost-response' && thread.id === outgoingId) return { kind: 'unavailable' };
          break;
        case 'remove':
          thread.members = thread.members?.filter((member) => member.accountId !== command.accountId) ?? [];
          break;
        case 'invite': {
          const person: Recipient | undefined = [amber, muna, sonja, sam, sol, sameName, newContact].find(
            (account) => account.accountId === command.accountId,
          );
          if (!person || thread.members?.some((member) => member.accountId === person.accountId))
            return { kind: 'invalid' };
          thread.members = [...(thread.members ?? []), { ...person, membership: 'invited' }];
          break;
        }
        case 'read':
          thread.unreadCount = 0;
          thread.readThroughMessageId = command.messageId;
          break;
        case 'send': {
          if (failedSend === undefined) {
            failedSend = command.clientMessageId;
            return { kind: 'unavailable' };
          }
          if (command.clientMessageId !== failedSend || command.body !== retryBody) return { kind: 'invalid' };
          const message = {
            id: 'retried-message',
            senderAccountId: amber.accountId,
            body: command.body,
            createdAt: at,
          };
          thread.preview = message.body;
          history.set(thread.id, [message, ...(history.get(thread.id) ?? [])]);
          return { kind: 'ready', data: {} };
        }
        case 'transfer':
          thread.ownerAccountId = command.accountId;
          break;
      }
      return { kind: 'ready', data: { conversationId: thread.id } };
    },
  };
}

function MessagingExample({ path, scenario }: { path: string; scenario: Scenario }) {
  const { router, queryClient } = useMemo(() => {
    const port = fixture(scenario);
    const queryClient = new QueryClient();
    const closed = () => {};
    const root = createRootRoute({
      component: () => {
        const match = messages.useMatch();
        const thread = conversation.useMatch({ shouldThrow: false });
        return (
          <main className="mx-auto w-full max-w-5xl px-3 py-6">
            <MessagingWorkspace
              port={port}
              locale={getLocale()}
              search={match.search}
              conversationId={thread?.params.conversationId}
              closed={closed}
            />
          </main>
        );
      },
    });
    const messages = createRoute({ getParentRoute: () => root, path: '/messages', validateSearch: messagingSearch });
    const conversation = createRoute({ getParentRoute: () => messages, path: '/$conversationId' });
    return {
      queryClient,
      router: createRouter({
        routeTree: root.addChildren([messages.addChildren([conversation])]),
        history: createMemoryHistory({ initialEntries: [path] }),
      }),
    };
  }, [scenario, path]);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

export const Typing: Story = {
  render: () => (
    <PresencePreview
      entries={[
        { topic: { kind: 'account', accountId: sonja.accountId }, value: { users: [], online: true } },
        {
          topic: { kind: 'conversation.typing', conversationId: directId, membershipId: directMembership },
          value: { users: [sonja] },
        },
      ]}
    >
      <MessagingExample path={`/messages/${directId}`} scenario="populated" />
    </PresencePreview>
  ),
};

export const Inbox: Story = {
  render: () => <MessagingExample path="/messages" scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('link', { name: /^Muna/ });
    await page.findByRole('link', { name: /^Sol/ });
    await page.findByRole('link', { name: /^Tuesday readers/ });
    await expect(page.queryByText(requestBody)).toBeNull();
    await expect(page.getByRole('link', { name: /^Sonja/ })).toHaveAccessibleName(
      expect.stringContaining(m.messaging_directory_unread({ count: '1' })),
    );
    await expect(page.queryByRole('tab')).toBeNull();
  },
};

export const Empty: Story = {
  render: () => <MessagingExample path="/messages" scenario="empty" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('heading', { name: m.messaging_directory_empty() });
    await expect(page.queryByText(m.messaging_page_select())).toBeNull();
    await userEvent.click(page.getByRole('link', { name: m.messaging_page_new_message() }));
    await page.findByRole('textbox', { name: m.messaging_start_handle() });
  },
};

export const FindInLoadedConversations: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path="/messages" scenario="paged" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const search = await page.findByRole('searchbox', { name: m.rwmessagefind_search() });
    await userEvent.click(page.getByRole('button', { name: m.rw_messages_unread() }));
    await expect(page.getByRole('link', { name: /^Tuesday readers/ })).toBeVisible();
    await expect(page.queryByRole('link', { name: /^Muna/ })).toBeNull();
    await userEvent.type(search, '  SONJA');
    await expect(page.getByText(m.rwmessagefind_empty())).toBeVisible();
    await expect(page.queryByRole('link', { name: /^Sonja/ })).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.messaging_directory_load_more() }));
    const match = await page.findByRole('link', { name: /^Sonja/ });
    await expect(match).toHaveAccessibleName(expect.stringContaining(m.messaging_directory_unread({ count: '1' })));
    await expect(search).toHaveValue('  SONJA');
    await expect(page.queryByRole('button', { name: m.messaging_directory_load_more() })).toBeNull();
    await expect(page.queryByRole('region', { name: m.messaging_chat_history_label() })).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.rwmessagefind_clear() }));
    await expect(search).toHaveFocus();
    await userEvent.click(page.getByRole('button', { name: m.rwmessagefind_incoming() }));
    await expect(page.getByRole('link', { name: /^Muna/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Tuesday readers — translators/ })).toBeVisible();
    await expect(page.queryByRole('link', { name: /^Sol/ })).toBeNull();
    await expect(page.queryByRole('link', { name: /^Sonja/ })).toBeNull();
    await expect(canvasElement.textContent).not.toContain(requestBody);
    await userEvent.type(search, 'reading notes');
    await expect(page.getByText(m.rwmessagefind_empty())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(search).toHaveValue('');
    await userEvent.type(search, '冬の読書会');
    await expect(page.getByRole('link', { name: /^Tuesday readers — translators/ })).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

async function returnToInbox(canvasElement: HTMLElement) {
  const back = within(canvasElement).getByRole('link', { name: m.messaging_page_back() });
  back.focus();
  await userEvent.keyboard('{Enter}');
}

export const ChangedDirectorySearch: Story = {
  tags: ['interaction'],
  beforeEach() {
    delayedPage = Promise.withResolvers<void>();
    return () => {
      delayedPage?.resolve();
      delayedPage = undefined;
    };
  },
  render: () => <MessagingExample path="/messages" scenario="paged" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const search = await page.findByRole('searchbox', { name: m.rwmessagefind_search() });
    await userEvent.type(search, 'sonja');
    await userEvent.click(page.getByRole('button', { name: m.messaging_directory_load_more() }));
    await page.findByRole('button', { name: m.messaging_directory_loading_more() });
    await userEvent.clear(search);
    await userEvent.type(search, 'elsewhere');
    delayedPage!.resolve();
    await page.findByRole('button', { name: m.messaging_directory_load_more() });
    await userEvent.clear(search);
    await expect(page.queryByRole('link', { name: /^Sonja/ })).toBeNull();
    await expect(search).toHaveFocus();
  },
};

export const SameNameContacts: Story = {
  name: 'Two Sam Riveras · history and replies',
  tags: ['interaction'],
  render: () => <MessagingExample path="/messages" scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const query = await page.findByRole('searchbox', { name: m.rwmessagefind_search() });
    await userEvent.type(query, 'Sam Rivera');
    const closed = page.getByRole('link', { name: /^Sam Rivera @sam-rivera/ });
    const active = page.getByRole('link', { name: /^Sam Rivera @sam-reads/ });
    await expect(closed).toHaveAccessibleName(expect.stringContaining(m.messaging_page_read_only()));
    await expect(page.queryByText('See you at the winter meeting.')).toBeNull();
    closed.focus();
    await userEvent.keyboard('{Enter}');
    await page.findByRole('heading', { name: 'Sam Rivera @sam-rivera' });
    await page.findByText('See you at the winter meeting.');
    await expect(page.queryByRole('textbox')).toBeNull();
    await returnToInbox(canvasElement);
    await waitFor(() => expect(closed).toHaveFocus());
    await expect(query).toHaveValue('Sam Rivera');
    await userEvent.clear(query);
    await userEvent.type(query, '@SAM-READS');
    await expect(page.queryByRole('link', { name: /^Sam Rivera @sam-rivera/ })).toBeNull();
    active.focus();
    await userEvent.keyboard('{Enter}');
    await page.findByRole('heading', { name: 'Sam Rivera @sam-reads' });
    const compose = await page.findByRole('textbox', { name: m.messaging_chat_compose_label() });
    await waitFor(() => expect(compose).toBeEnabled());
    await userEvent.type(compose, retryBody);
    await returnToInbox(canvasElement);
    await waitFor(() => expect(active).toHaveFocus());
    await userEvent.click(page.getByRole('link', { name: m.messaging_page_new_message() }));
    const handle = await page.findByRole('textbox', { name: m.messaging_start_handle() });
    await userEvent.type(handle, '@sam-rivera{Enter}');
    await page.findByRole('button', { name: m.messaging_start_open_closed() });
    await expect(canvasElement.textContent).not.toContain('See you at the winter meeting.');
    await userEvent.clear(handle);
    await userEvent.type(handle, '@sam-reads{Enter}');
    const reopen = await page.findByRole('button', { name: m.messaging_page_open_conversation() });
    await expect(page.queryByRole('region', { name: m.messaging_chat_history_label() })).toBeNull();
    reopen.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(page.getByRole('textbox', { name: m.messaging_chat_compose_label() })).toHaveValue(retryBody),
    );
  },
};

async function firstRequest(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  await userEvent.click(await page.findByRole('link', { name: m.messaging_page_new_message() }));
  const handle = await page.findByRole('textbox', { name: m.messaging_start_handle() });
  await userEvent.type(handle, '@muna{Enter}');
  await page.findByRole('button', { name: m.messaging_start_review_request() });
  await expect(canvasElement.textContent).not.toContain(requestBody);
  await userEvent.clear(handle);
  await userEvent.type(handle, '@sam-notes{Enter}');
  await userEvent.click(await page.findByRole('button', { name: m.messaging_start_choose_recipient() }));
  const draft = await page.findByRole('textbox', { name: m.messaging_start_first_message() });
  await expect(page.getByText('@sam-notes')).toBeVisible();
  await userEvent.type(draft, retryBody);
  const change = page.getByRole('button', { name: m.messaging_start_change_recipient() });
  await userEvent.click(change);
  const confirmation = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
  await expect(confirmation).toHaveTextContent('@sam-notes');
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(change).toHaveFocus());
  await expect(draft).toHaveValue(retryBody);
  await userEvent.click(page.getByRole('button', { name: m.messaging_start_send_request() }));
  const retry = await page.findByRole('button', { name: m.messaging_start_retry_request() });
  await expect(draft).toHaveAttribute('readonly');
  await expect(draft).toHaveValue(retryBody);
  await expect(page.queryByRole('button', { name: m.messaging_start_send_request() })).toBeNull();
  draft.focus();
  await userEvent.keyboard('{Enter}');
  await expect(retry).toBeEnabled();
  return retry;
}

export const UnconfirmedRequest: Story = {
  render: () => <MessagingExample path="/messages" scenario="lost-request" />,
  play: async ({ canvasElement }) => {
    await firstRequest(canvasElement);
  },
};

export const RetryFirstRequest: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path="/messages" scenario="lost-request" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const retry = await firstRequest(canvasElement);
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await page.findByRole('heading', { name: 'Sam Rivera @sam-notes' });
    await page.findByText(m.messaging_request_sent());
    await expect(page.getByText(retryBody)).toBeVisible();
    await returnToInbox(canvasElement);
    const result = await page.findByRole('link', { name: /^Sam Rivera @sam-notes/ });
    await waitFor(() => expect(result).toHaveFocus());
    await expect(result).toHaveAccessibleName(expect.stringContaining(m.messaging_directory_sent_request()));
    await expect(canvasElement.textContent).not.toContain(retryBody);
  },
};

export const RequestReturn: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path="/messages" scenario="paged" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const search = await page.findByRole('searchbox', { name: m.rwmessagefind_search() });
    const incoming = page.getByRole('button', { name: m.rwmessagefind_incoming() });
    await userEvent.click(incoming);
    await userEvent.type(search, 'muna');
    const origin = page.getByRole('link', { name: /^Muna/ });
    origin.focus();
    await userEvent.keyboard('{Enter}');
    await page.findByText(requestBody);
    await returnToInbox(canvasElement);
    await waitFor(() => expect(origin).toHaveFocus());
    await expect(search).toHaveValue('muna');
    await expect(incoming).toHaveAttribute('aria-pressed', 'true');
    await expect(canvasElement.textContent).not.toContain(requestBody);
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await page.findByRole('button', { name: m.messaging_request_accept() }));
    await page.findByRole('textbox', { name: m.messaging_chat_compose_label() });
    await returnToInbox(canvasElement);
    await waitFor(() => expect(incoming).toHaveFocus());
    await expect(page.getByText(m.rwmessagefind_empty())).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: m.refinement_clear() }));
    await expect(search).toHaveFocus();
    await expect(search).toHaveValue('');
    await expect(page.getByRole('link', { name: /^Muna/ })).toBeVisible();
  },
};

export const RecoverInbox: Story = {
  render: () => <MessagingExample path="/messages" scenario="unavailable" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('heading', { name: m.messaging_page_unavailable() });
    await userEvent.click(page.getByRole('button', { name: m.messaging_page_retry() }));
    await page.findByRole('heading', { name: m.messaging_directory_empty() });
  },
};

export const Closed: Story = {
  render: () => <MessagingExample path={`/messages/${groupId}`} scenario="closed" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('heading', { name: m.messaging_page_denied() });
    await expect(page.queryByText(groupMessage)).toBeNull();
  },
};

export const AcceptRequest: Story = {
  render: () => <MessagingExample path="/messages" scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('link', { name: /^Muna/ }));
    await page.findByText(requestBody);
    await expect(page.queryByRole('textbox', { name: m.messaging_chat_compose_label() })).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.messaging_request_accept() }));
    await page.findByRole('textbox', { name: m.messaging_chat_compose_label() });
    await expect(page.getByText(m.rwinviteresult_accepted())).toBeVisible();
    await expect(page.queryByRole('button', { name: m.messaging_request_decline() })).toBeNull();
    await page.findByText(requestBody);
  },
};

export const UnconfirmedDecline: Story = {
  tags: ['interaction'],
  render: () => (
    <div className="mx-auto max-w-[390px]">
      <MessagingExample path="/messages" scenario="lost-response" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const filter = await page.findByRole('button', { name: m.rwmessagefind_incoming() });
    await userEvent.click(filter);
    await userEvent.click(page.getByRole('link', { name: /^Muna/ }));
    const decline = await page.findByRole('button', { name: m.messaging_request_decline() });
    decline.focus();
    await userEvent.keyboard('{Enter}');
    const check = await page.findByRole('button', { name: m.rwinviteresult_check() });
    await waitFor(() => expect(check).toHaveFocus());
    await expect(page.getByText(m.rwinviteresult_uncertain())).toBeVisible();
    await expect(page.queryByText(requestBody)).toBeNull();
    await expect(page.queryByRole('button', { name: m.messaging_request_accept() })).toBeNull();
    await expect(page.queryByRole('button', { name: m.messaging_request_decline() })).toBeNull();
    await userEvent.keyboard('{Enter}');
    await page.findByText(requestBody);
    await expect(page.queryByRole('region', { name: m.messaging_chat_history_label() })).toBeNull();
    await expect(page.queryByText(m.rwinviteresult_declined())).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.messaging_request_decline() }));
    await expect(await page.findByText(m.rwinviteresult_declined())).toBeVisible();
    await waitFor(() => expect(filter).toHaveFocus());
    await expect(page.queryByRole('link', { name: /^Muna/ })).toBeNull();
    await expect(canvasElement.textContent).not.toContain(requestBody);
  },
};

export const WithdrawRequest: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path={`/messages/${outgoingId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: m.messaging_page_withdraw_request() }));
    await expect(await page.findByText(m.rwinviteresult_withdrawn())).toBeVisible();
    await expect(page.queryByRole('link', { name: /^Sol/ })).toBeNull();
    await userEvent.click(page.getByRole('link', { name: /^Muna/ }));
    await page.findByText(requestBody);
    await expect(page.queryByText(m.rwinviteresult_withdrawn())).toBeNull();
  },
};

export const LostAccessAfterWithdrawal: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path={`/messages/${outgoingId}`} scenario="lost-response" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: m.messaging_page_withdraw_request() }));
    await userEvent.click(await page.findByRole('button', { name: m.rwinviteresult_check() }));
    await page.findByRole('heading', { name: m.messaging_page_denied() });
    await expect(page.queryByRole('button', { name: m.messaging_page_withdraw_request() })).toBeNull();
    await expect(page.queryByText(m.rwinviteresult_withdrawn())).toBeNull();
    await expect(canvasElement.textContent).not.toContain('Shall we compare translations?');
    await userEvent.click(page.getByRole('link', { name: m.messaging_page_back() }));
    await expect(await page.findByRole('link', { name: /^Muna/ })).toBeVisible();
    await expect(page.queryByRole('link', { name: /^Sol/ })).toBeNull();
  },
};

export const DeclineInvitation: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path="/messages" scenario="paged" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: m.messaging_directory_load_more() }));
    await userEvent.click(await page.findByRole('link', { name: /^Tuesday readers — translators/ }));
    await page.findByText(m.rwinviteresult_group_hint());
    await expect(page.getByRole('button', { name: m.messaging_request_accept_invitation() })).toBeVisible();
    await expect(page.queryByRole('region', { name: m.messaging_chat_history_label() })).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.messaging_request_decline() }));
    await expect(await page.findByText(m.rwinviteresult_invitation_declined())).toBeVisible();
    await expect(canvasElement.textContent).not.toContain(invitationTitle);
  },
};

export const RetrySend: Story = {
  render: () => <MessagingExample path={`/messages/${groupId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await within(await page.findByRole('region', { name: m.messaging_chat_history_label() })).findByText(groupMessage);
    await userEvent.type(await page.findByRole('textbox', { name: m.messaging_chat_compose_label() }), retryBody);
    await userEvent.click(page.getByRole('button', { name: m.messaging_chat_send() }));
    await userEvent.click(await page.findByRole('button', { name: m.messaging_chat_retry_message() }));
    await waitFor(() => expect(page.queryByRole('button', { name: m.messaging_chat_retry_message() })).toBeNull());
    await within(page.getByRole('region', { name: m.messaging_chat_history_label() })).findByText(retryBody);
  },
};

export const GroupConversation: Story = {
  render: () => <MessagingExample path={`/messages/${groupId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await within(await page.findByRole('region', { name: m.messaging_chat_history_label() })).findByText(groupMessage);
    const group = await openResourceDetails(canvasElement, m.messaging_group_details());
    await group.findByRole('button', { name: m.messaging_group_transfer_name({ name: 'Sonja @sonja' }) });
  },
};

export const FindBySpeaker: Story = {
  render: () => <MessagingExample path="/messages" scenario="speakers" />,
};

export const SpeakerNoLongerVisible: Story = {
  render: () => <MessagingExample path={`/messages/${groupId}`} scenario="speaker-lost" />,
};

async function visitFirstMeeting(canvasElement: HTMLElement) {
  const reader = within(await within(canvasElement).findByRole('group', { name: 'Tuesday readers' }));
  const viewport = await reader.findByRole('region', { name: m.messaging_chat_history_label() });
  const compose = reader.getByRole('textbox', { name: m.messaging_chat_compose_label() });
  await userEvent.type(compose, readingDraft);
  const note = (index: number) => viewport.querySelector(`[data-message-id="reading-note-${index}"]`);
  for (const start of [50, 100, 150, 200, 250]) {
    await userEvent.click(await reader.findByRole('button', { name: m.messaging_chat_load_older() }));
    await waitFor(() => expect(note(start)).toBeInTheDocument());
  }
  await expect(within(viewport).getByText(openingNote)).toBeInTheDocument();
  await expect(within(viewport).queryByText(groupMessage)).toBeNull();
  await expect(note(50)).toBeNull();
  await expect(note(100)).toBeInTheDocument();
  await expect(reader.getByRole('button', { name: m.rwdmfind_label() })).toHaveFocus();
  await expect(compose).toHaveValue(readingDraft);
  return { reader, viewport, compose, note };
}

export const LongReadingHistory: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path={`/messages/${groupId}`} scenario="long-history" />,
  play: async ({ canvasElement }) => {
    const { reader, viewport } = await visitFirstMeeting(canvasElement);
    await userEvent.keyboard('{Enter}');
    const input = reader.getByRole('searchbox', { name: m.rwdmfind_label() });
    await userEvent.type(input, 'Welcome{Enter}');
    await waitFor(() => expect(viewport.querySelector('mark')).toHaveTextContent('Welcome'));
    await expect(input).toHaveFocus();
    await expect(reader.getByRole('button', { name: m.messaging_newer_page() })).toBeEnabled();
    await expect(reader.getByRole('button', { name: m.messaging_back_latest() })).toBeEnabled();
  },
};

export const ReturnToLatest: Story = {
  ...LongReadingHistory,
  play: async ({ canvasElement }) => {
    const { reader, viewport, compose, note } = await visitFirstMeeting(canvasElement);
    await userEvent.click(reader.getByRole('button', { name: m.messaging_newer_page() }));
    await waitFor(() => expect(note(50)).toBeInTheDocument());
    await expect(note(100)).toBeNull();
    await expect(within(viewport).queryByText(groupMessage)).toBeNull();
    await expect(reader.getByRole('button', { name: m.messaging_back_latest() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const latest = await within(viewport).findByText(groupMessage);
    await waitFor(() => {
      const bounds = viewport.getBoundingClientRect();
      const bubble = latest.getBoundingClientRect();
      expect(bubble.top).toBeLessThan(bounds.bottom);
      expect(bubble.bottom).toBeGreaterThan(bounds.top);
    });
    await expect(reader.getByRole('button', { name: m.messaging_chat_load_older() })).toHaveFocus();
    await expect(compose).toHaveValue(readingDraft);
  },
};

export const FindInLoadedHistory: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path={`/messages/${groupId}`} scenario="history" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const viewport = await page.findByRole('region', { name: m.messaging_chat_history_label() });
    const compose = page.getByRole('textbox', { name: m.messaging_chat_compose_label() });
    const opener = page.getByRole('button', { name: m.rwdmfind_label() });
    const current = () => viewport.querySelector('mark');
    const row = () => current()?.closest('[data-message-id]');
    const inHistory = (element: Element) => {
      const bounds = viewport.getBoundingClientRect();
      const target = element.getBoundingClientRect();
      expect(target.top).toBeLessThan(bounds.bottom);
      const finder = page.getByRole('search', { name: m.rwdmfind_label() });
      expect(target.top).toBeGreaterThanOrEqual(Math.max(bounds.top, finder.getBoundingClientRect().bottom));
    };
    const original = viewport.querySelector('[data-message-id="long-message"]');
    await userEvent.type(compose, 'Compare chapter notes tomorrow.');
    await userEvent.click(opener);
    const input = page.getByRole('searchbox', { name: m.rwdmfind_label() });
    await expect(input).toHaveFocus();
    await expect(page.getByText(m.rwdmfind_older())).toBeVisible();
    await userEvent.type(input, 'chapter');
    await expect(page.getByText(m.rwdmfind_count({ count: 2 }))).toBeVisible();
    await expect(current()).toBeNull();
    await userEvent.keyboard('{Enter}');
    await expect(row()).toBe(original);
    await expect(input).toHaveFocus();
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
    await expect(row()).toHaveAttribute('data-message-id', 'latest-message');
    await userEvent.click(page.getByRole('button', { name: m.messaging_chat_load_older() }));
    await page.findByText(m.reader_find_position({ position: 4, count: 4 }));
    await expect(row()).toHaveAttribute('data-message-id', 'latest-message');
    await expect(page.getByRole('region', { name: m.messaging_chat_history_label() })).toBe(viewport);
    await expect(viewport.querySelector('[data-message-id="long-message"]')).toBe(original);
    const next = page.getByRole('button', { name: m.reader_find_next() });
    await userEvent.click(next);
    await expect(row()).toHaveAttribute('data-message-id', 'reading-plan');
    await expect(current()).toHaveTextContent('Chapter');
    await waitFor(() => inHistory(current()!));
    await userEvent.click(next);
    await expect(row()).toHaveAttribute('data-message-id', 'reading-plan');
    await expect(current()).toHaveTextContent('chapter');
    await userEvent.click(page.getByRole('button', { name: m.reader_find_previous() }));
    await expect(current()).toHaveTextContent('Chapter');
    await userEvent.click(page.getByRole('button', { name: m.rwdmfind_latest() }));
    await expect(current()).toBeNull();
    await waitFor(() => inHistory(within(viewport).getByText(groupMessage)));
    await expect(input).toHaveValue('chapter');
    const from = page.getByRole('combobox', { name: m.rwdmfind_from() });
    await chooseSelectOptionByName(from, m.messaging_chat_self());
    await expect(page.getByText(m.rwdmfind_count({ count: 1 }))).toBeVisible();
    await userEvent.click(next);
    await expect(row()).toBe(original);
    await chooseSelectOptionByName(from, 'Sonja @sonja');
    await expect(current()).toBeNull();
    await userEvent.click(next);
    await expect(row()).toHaveAttribute('data-message-id', 'reading-plan');
    await chooseSelectOptionByName(from, m.rwdmfind_anyone());
    await userEvent.clear(input);
    await userEvent.type(input, 'tomorrow');
    await expect(page.getByText(m.rwdmfind_empty())).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    await userEvent.keyboard('{Escape}');
    await expect(opener).toHaveFocus();
    await expect(compose).toHaveValue('Compare chapter notes tomorrow.');
  },
};

export const LeaveGroup: Story = {
  render: () => <MessagingExample path={`/messages/${groupId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await within(await page.findByRole('region', { name: m.messaging_chat_history_label() })).findByText(groupMessage);
    const group = await openResourceDetails(canvasElement, m.messaging_group_details());
    await userEvent.click(
      group.getByRole('button', { name: m.messaging_group_withdraw_name({ name: 'Sam Rivera @sam-rivera' }) }),
    );
    const doc = within(canvasElement.ownerDocument.body);
    const withdrawing = await doc.findByRole('alertdialog');
    await waitFor(() => expect(withdrawing).toBeVisible());
    await expect(withdrawing).toHaveTextContent('@sam-rivera');
    await expect(withdrawing).not.toHaveTextContent('@sam-reads');
    await userEvent.click(within(withdrawing).getByRole('button', { name: m.messaging_group_withdraw() }));
    await waitFor(() =>
      expect(
        group.queryByRole('button', { name: m.messaging_group_withdraw_name({ name: 'Sam Rivera @sam-rivera' }) }),
      ).toBeNull(),
    );
    await expect(
      group.getByRole('button', { name: m.messaging_group_transfer_name({ name: 'Sam Rivera @sam-reads' }) }),
    ).toBeEnabled();
    await userEvent.click(group.getByRole('button', { name: m.messaging_group_leave() }));
    const departing = await doc.findByRole('alertdialog');
    await waitFor(() => expect(within(departing).getByText(m.messaging_group_owner_leave_detail())).toBeVisible());
    await userEvent.click(within(departing).getByRole('button', { name: m.messaging_group_leave() }));
    await page.findByRole('link', { name: /^Muna/ });
    await waitFor(() => expect(page.queryAllByText(groupMessage)).toHaveLength(0));
    await expect(page.queryByRole('link', { name: /^Tuesday readers/ })).toBeNull();
  },
};

export const ExistingDirectFromProfile: Story = {
  render: () => <MessagingExample path={`/messages?to=${muna.accountId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByText(requestBody);
    await page.findByRole('button', { name: m.messaging_request_accept() });
    await expect(page.queryByText(m.messaging_start_first_message())).toBeNull();
  },
};

export const ExistingDirectDuringSend: Story = {
  render: () => <MessagingExample path={`/messages?to=${sonja.accountId}`} scenario="direct-race" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const draft = await page.findByRole('textbox', { name: m.messaging_start_first_message() });
    await userEvent.type(draft, retryBody);
    await userEvent.click(page.getByRole('button', { name: m.messaging_start_send_request() }));
    const open = await page.findByRole('link', { name: m.messaging_page_open_conversation() });
    await expect(draft).toHaveValue(retryBody);
    await expect(page.queryByText(m.messaging_start_failed())).toBeNull();
    await expect(page.queryByRole('button', { name: m.messaging_start_send_request() })).toBeNull();
    await userEvent.click(open);
    const history = await page.findByRole('region', { name: m.messaging_chat_history_label() });
    await expect(within(history).getByText(directMessage)).toBeVisible();
    await expect(within(history).queryByText(retryBody)).toBeNull();
  },
};

export const InviteFromProfile: Story = {
  render: () => <MessagingExample path={`/messages?invite=${muna.accountId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await chooseSelectOptionByName(
      await page.findByRole('combobox', { name: m.messaging_start_group_label() }),
      'Tuesday readers',
    );
    await userEvent.click(page.getByRole('button', { name: m.messaging_start_invite_action() }));
    await expect(await page.findByText(m.messaging_start_sent_invitation())).toBeVisible();
    await expect(page.queryByRole('button', { name: m.messaging_start_invite_action() })).toBeNull();
  },
};

export const DraftReturn: Story = {
  tags: ['interaction'],
  render: () => <MessagingExample path="/messages" scenario="populated" />,
  play: async ({ canvasElement, globals }) => {
    const page = within(canvasElement);
    const origin = await page.findByRole('link', { name: /^Tuesday readers/ });
    origin.focus();
    await userEvent.keyboard('{Enter}');
    const input = await page.findByRole('textbox', { name: m.messaging_chat_compose_label() });
    await waitFor(() => expect(input).toBeEnabled());
    if (globals.viewport?.value === 'phone390') await expect(origin).not.toBeVisible();
    else if (globals.viewport?.value === 'desktop1280') await expect(origin).toBeVisible();
    await userEvent.type(input, 'Page 37{Enter}The train arrives.');
    await expect(input).toHaveValue('Page 37\nThe train arrives.');
    await returnToInbox(canvasElement);
    await waitFor(() => expect(origin).toHaveFocus());
    await expect(page.queryByRole('textbox')).toBeNull();
    await expect(origin).toHaveAccessibleName(expect.stringContaining(m.rwmessagefind_draft()));
    await expect(canvasElement.textContent).not.toContain('The train arrives.');
    const unfinished = page.getByRole('button', { name: m.rwmessagefind_unfinished() });
    await userEvent.click(unfinished);
    await expect(page.queryByRole('link', { name: /^Sonja/ })).toBeNull();
    origin.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(page.getByRole('textbox')).toHaveValue('Page 37\nThe train arrives.'));
    await userEvent.clear(page.getByRole('textbox'));
    await returnToInbox(canvasElement);
    await waitFor(() => expect(unfinished).toHaveFocus());
    await expect(page.getByText(m.rwmessagefind_unfinished_empty())).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const SwitchReaders: Story = {
  render: () => <MessagingExample path={`/messages/${groupId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const compose = () => page.getByRole('textbox', { name: m.messaging_chat_compose_label() });
    await waitFor(() => expect(compose()).toBeEnabled());
    await userEvent.type(compose(), retryBody);
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await page.findByRole('button', { name: m.messaging_chat_retry_message() });
    await expect(compose()).toHaveFocus();
    const back = () => page.queryByRole('link', { name: m.messaging_page_back() });
    if (back()) await userEvent.click(back()!);
    await userEvent.click(await page.findByRole('link', { name: /^Sonja/ }));
    await page.findByRole('heading', { name: 'Sonja @sonja' });
    await expect(page.queryByText(retryBody)).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.messaging_page_leave() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: m.messaging_group_cancel() }));
    if (back()) await userEvent.click(back()!);
    await userEvent.click(page.getByRole('button', { name: m.rwmessagefind_unfinished() }));
    const pending = page.getByRole('link', { name: /^Tuesday readers/ });
    await expect(pending).toHaveAccessibleName(expect.stringContaining(m.messaging_chat_send_failed()));
    await expect(canvasElement.textContent).not.toContain(retryBody);
    await userEvent.click(pending);
    await userEvent.click(await page.findByRole('button', { name: m.messaging_chat_retry_message() }));
    await waitFor(() => expect(page.queryByRole('button', { name: m.messaging_chat_retry_message() })).toBeNull());
    const reader = page.getByRole('group', { name: 'Tuesday readers' });
    const panel = page.getByRole('region', { name: m.messaging_chat_history_label() });
    await expect(reader).toContainElement(panel);
    await within(panel).findByText(retryBody);
  },
};

export const ReadOnly: Story = {
  render: () => <MessagingExample path={`/messages/${archivedId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByText('See you at the winter meeting.');
    await expect(page.queryByRole('textbox')).toBeNull();
    await expect(page.queryByRole('button', { name: m.messaging_chat_send() })).toBeNull();
  },
};

export const NoMembership: Story = {
  render: () => <MessagingExample path={`/messages/${withdrawnId}`} scenario="populated" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('heading', { name: m.messaging_page_denied() });
    await expect(page.queryByRole('region', { name: m.messaging_chat_history_label() })).toBeNull();
    await expect(page.queryByRole('button', { name: m.rwdmfind_label() })).toBeNull();
    await expect(page.queryByRole('textbox')).toBeNull();
    await expect(page.queryByRole('button', { name: m.messaging_page_leave() })).toBeNull();
  },
};

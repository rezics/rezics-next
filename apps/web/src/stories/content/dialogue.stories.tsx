import { fromMarkdown, fromPlainText } from '@rezics/document';
import {
  projectConversation,
  type Conversation,
  type ConversationDraft,
  type ConversationSelection,
  type PublishedConversation,
} from '@rezics/document/conversation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../kernel/fake/knowledge-memos';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { forkHref, readingHref, studioHref } from '../../conversations/addresses';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { websiteSignInHref } from '../../session/return-target';
import { PageStory } from '../page';

const owner = '14bbe36a-7914-4d65-b15b-fac7bd2f2ba9';
const source = { id: '89091a1c-56de-4757-8437-53c37fc14422', revisionId: '071a2047-071e-420b-969f-9d32377ad8a1' };
const exchange: Conversation = {
  version: 'rezics-conversation-v1',
  title: 'What did the lighthouse keeper see?',
  participants: [
    { id: 'author', kind: 'human', displayName: 'Sam' },
    { id: 'analyst', kind: 'agent', displayName: 'Research assistant' },
  ],
  messages: [
    {
      id: 'q',
      participantId: 'author',
      body: fromMarkdown('Why does the log mention two flashes? >!Check the private notes.!<'),
    },
    {
      id: 'a',
      parentId: 'q',
      participantId: 'analyst',
      generation: { sourceModelName: 'Chart reader', provenance: 'declared' },
      body: fromPlainText('The beacon flashed twice every thirty seconds.'),
    },
    {
      id: 'b',
      parentId: 'q',
      participantId: 'analyst',
      generation: { sourceModelName: 'Log index', provenance: 'imported' },
      body: fromPlainText('Both flashes were recorded well before sunset.'),
    },
    {
      id: 'follow',
      parentId: 'b',
      replyTo: 'a',
      participantId: 'author',
      body: fromPlainText('Compare the times with the ferry timetable.'),
    },
  ],
};
const id = (i: number) => '0b984a67-722d-7b64-b337-' + String(1000 - i).padStart(12, '0');
const titles = [
  exchange.title,
  'Restoring the harbour map',
  'Restoring the harbour map',
  'An interview with the night crew',
  'Rules for converting bearings between the old chart and the new edition of the North Channel sailing directions',
  'Who built the first electric light?',
  'Two readings of the captain’s diary',
];
// The last answer shares a model label with the first. Only the parent connects them.
// A two-turn excerpt must omit both the notebook and the directed follow-up.
const replies: Conversation = {
  ...exchange,
  messages: [
    ...Array.from({ length: 39 }, (_, i) => ({
      id: 'log-' + i,
      ...(i ? { parentId: 'log-' + (i - 1) } : {}),
      participantId: 'author',
      body: fromPlainText('Private notebook entry ' + (i + 1)),
    })),
    { ...exchange.messages[0]!, parentId: 'log-38' },
    ...exchange.messages.slice(1),
    {
      id: 'reading',
      parentId: 'q',
      participantId: 'analyst',
      generation: { sourceModelName: 'Chart reader', provenance: 'imported' },
      body: fromPlainText('The log lists two separate lights. Only one was on the chart.'),
    },
  ],
};

type Scenario =
  | 'transcript'
  | 'writing'
  | 'replies'
  | 'ordinary'
  | 'empty'
  | 'long'
  | 'stale'
  | 'uncertain'
  | 'lost-create'
  | 'find';

function setup(scenario: Scenario, accountId = owner) {
  const drafts: ConversationDraft[] = Array.from(
    { length: scenario === 'empty' ? 0 : scenario === 'find' ? 36 : scenario === 'long' ? 33 : titles.length },
    (_, i) => ({
      id: id(i),
      revisionId: crypto.randomUUID(),
      publicId: i === 0 ? source.id : null,
      publicationId: i === 0 ? source.revisionId : null,
      conversation: { ...exchange, title: titles[i] ?? (i === 32 ? 'Last crossing to Iceland' : 'Logbook ' + (i + 1)) },
    }),
  );
  if (scenario === 'find') {
    for (const [i, draft] of drafts.slice(32).entries()) {
      draft.conversation = {
        ...replies,
        title: 'Restoring the harbour map',
        source: i === 0 ? 'Claude' : 'ChatGPT',
        messages: [
          ...replies.messages.slice(0, 39),
          {
            ...exchange.messages[0]!,
            parentId: i === 2 ? 'log-37' : 'log-38',
            body:
              i === 2
                ? fromMarkdown('What did the storm damage? >!Moon arch!<')
                : fromMarkdown('Which pier is still in use? >!Moon arch!<'),
          },
          {
            ...exchange.messages[1]!,
            body: fromPlainText(
              i === 0
                ? 'The east pier closed.'
                : i === 2
                  ? 'The moon arch fell during a storm.'
                  : 'The moon arch was marked on an earlier chart.',
            ),
          },
          { ...exchange.messages[2]!, body: fromPlainText('The label has faded.') },
          { ...exchange.messages[3]!, body: fromPlainText('Try the west pier.') },
          {
            ...replies.messages[43]!,
            createdAt: '2025-03-12T04:12:00Z',
            body: fromPlainText(
              i === 0
                ? 'The stone gate is gone.'
                : i === 2
                  ? 'The moon arch was rebuilt in 1910.'
                  : 'The moon arch marks the ferry stop. The second moon arch marks the survey pier.',
            ),
          },
        ],
      };
    }
  }
  let failedRead = false;
  let previousReads = 0;
  if (scenario === 'lost-create') {
    // The recovered import has the same title and message count as both earlier drafts.
    for (const draft of drafts.slice(1, 3)) draft.conversation.messages = exchange.messages.slice(0, 2);
  }
  if (scenario === 'transcript') {
    // Review #2 + #4. Replacing Mira leaves the quotation, code and typed URL
    // for inspection. The apparent third heading belongs to the code sample.
    drafts[0]!.conversation = {
      ...exchange,
      title: 'Mira and the harbor lights',
      messages: [
        { id: 'past', participantId: 'author', body: fromPlainText('Mira sent a private invitation.') },
        {
          ...exchange.messages[0]!,
          parentId: 'past',
          body: fromMarkdown('Mira filed the log. >!MIRA — do not copy!<\n\n> “Ask MIRA to sign it.”'),
        },
        { ...exchange.messages[1]!, body: fromPlainText('MIRA — off the record.') },
        {
          ...exchange.messages[2]!,
          body: fromMarkdown(
            'Mira confirmed the date. See [the ledger](https://example.org/MIRA) for the original entry.\n\n' +
              'The fog lifted at dawn and the crossing began. The keeper copied this example into the log.\n\n' +
              '```txt\n#3 · Agent 4\nMIRA = "mira"\n```\n\nPlain text: https://example.org/MiraBay/MIRA',
          ),
        },
        { ...exchange.messages[3]!, body: fromPlainText('MIRA — follow up privately.') },
      ],
    };
  }
  if (scenario === 'writing') {
    // Two paths repeat the prompt. Only the second owns the chosen reply.
    drafts[0]!.publicId = null;
    drafts[0]!.publicationId = null;
    drafts[0]!.conversation = {
      ...replies,
      messages: [
        ...replies.messages.slice(0, 37),
        { ...exchange.messages[0]!, id: 'other-question', parentId: 'log-36' },
        {
          ...exchange.messages[1]!,
          id: 'other-answer',
          parentId: 'other-question',
          body: fromPlainText('The west lens was replaced.'),
        },
        { ...exchange.messages[0]!, parentId: 'log-36' },
        ...replies.messages.slice(40),
      ],
    };
  }
  if (scenario === 'replies') drafts[0]!.conversation = replies;
  let nextDraft = drafts.length;
  const publications = new Map<string, PublishedConversation | null>();
  publications.set(source.id, { ...source, conversation: exchange, anonymous: false, edited: false, excerpt: false });
  let failedKey: string | null = null;
  let lost: { key: string; body: string; draft: ConversationDraft } | undefined;
  const prior = globalThis.fetch;
  const path = '/v1/accounts/' + accountId + '/conversations';
  async function serve(...[input, init]: Parameters<typeof fetch>) {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const publicId = /^\/v1\/conversations\/([^/]+)$/.exec(url.pathname)?.[1];
    if (
      url.origin !== storyKernelOrigin ||
      (url.pathname !== path && !url.pathname.startsWith(path + '/') && !(publicId && publications.has(publicId)))
    )
      return prior(input, init);
    const request = new Request(input, init);
    const missing = () => Response.json({ code: 'not_found' }, { status: 404 });
    if (publicId) {
      const published = publications.get(publicId);
      const pinned = url.searchParams.get('revisionId');
      if (!published || (pinned && pinned !== published.revisionId)) return missing();
      return Response.json(published);
    }
    const [, key, command] = url.pathname.slice(path.length).split('/');
    const draft = drafts.find((row) => row.id === key);
    if (request.method === 'GET') {
      if (scenario === 'find' && key === id(34) && draft && !failedRead) {
        failedRead = true;
        draft.revisionId = crypto.randomUUID();
        draft.conversation.title = 'Restoring the harbour map, storm notes';
        return Response.json({}, { status: 503 });
      }
      if (scenario === 'find' && key === id(35) && draft && previousReads++ === 1) {
        draft.revisionId = crypto.randomUUID();
        draft.conversation = exchange;
      }
      if (key) return draft ? Response.json(draft) : missing();
      const offset = url.searchParams.get('cursor') === 'next' ? 32 : 0;
      return Response.json({
        items: drafts.slice(offset, offset + 32).map(({ id, revisionId, conversation }) => ({
          id,
          revisionId,
          title: conversation.title,
          messageCount: conversation.messages.length,
        })),
        nextCursor: drafts.length > offset + 32 ? 'next' : null,
      });
    }
    const data = (await request.json()) as {
      conversation: Conversation;
      selection: ConversationSelection;
      permissionConfirmed: boolean;
    };
    if (!key && request.method === 'POST') {
      const intent = request.headers.get('idempotency-key');
      if (lost && intent === lost.key)
        return lost.body === JSON.stringify(data) ? Response.json(lost.draft) : Response.json({}, { status: 409 });
      const created = {
        id: id(nextDraft++),
        revisionId: crypto.randomUUID(),
        publicId: null,
        publicationId: null,
        conversation: data.conversation,
      };
      drafts.unshift(created);
      // The first create was applied, but its reply never reached the editor.
      if (scenario === 'lost-create' && intent && !lost) {
        lost = { key: intent, body: JSON.stringify(data), draft: created };
        return Response.json({}, { status: 503 });
      }
      return Response.json(created);
    }
    if (!draft) return missing();
    if (request.method === 'PUT') {
      if (scenario === 'stale') return Response.json({ code: 'stale' }, { status: 412 });
      if (scenario === 'uncertain') {
        const intent = request.headers.get('idempotency-key');
        if (!failedKey || failedKey !== intent) {
          failedKey = intent;
          return Response.json({}, { status: 503 });
        }
      }
      draft.conversation = data.conversation;
      draft.revisionId = crypto.randomUUID();
      return Response.json(draft);
    }
    const { conversation, ...receipt } = draft;
    if (command === 'preview')
      return Response.json({
        conversation: projectConversation(conversation, data.selection),
        previewSha256: '0'.repeat(64),
      });
    if (command === 'publish' && data.permissionConfirmed) {
      const snapshot = projectConversation(conversation, data.selection);
      const anonymous = data.selection.anonymous;
      if (draft.publicId && publications.get(draft.publicId)?.anonymous !== anonymous) {
        publications.set(draft.publicId, null);
        draft.publicId = null;
      }
      draft.publicId ??= crypto.randomUUID();
      draft.publicationId = crypto.randomUUID();
      publications.set(draft.publicId, {
        id: draft.publicId,
        revisionId: draft.publicationId,
        conversation: snapshot,
        anonymous,
        edited: !!snapshot.edited,
        excerpt: !!snapshot.excerpt,
      });
    } else if (command === 'withdraw') {
      if (draft.publicId) publications.set(draft.publicId, null);
      draft.publicId = null;
      draft.publicationId = null;
      draft.revisionId = crypto.randomUUID();
    } else if (command === 'discard' && !draft.publicId) {
      drafts.splice(drafts.indexOf(draft), 1);
      return Response.json(receipt);
    } else return missing();
    return Response.json({
      id: draft.id,
      revisionId: draft.revisionId,
      publicId: draft.publicId,
      publicationId: draft.publicationId,
    });
  }
  globalThis.fetch = Object.assign(serve, { preconnect: prior.preconnect });
  return () => {
    if (globalThis.fetch === serve) globalThis.fetch = prior;
  };
}

const meta = { title: 'Content/Conversations/Dialogue', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function visit(path: (locale: string) => string, scenario: Scenario = 'ordinary', guest = false): Story {
  const prepareFixture = () => setup(scenario);
  return {
    render: () => (
      <PageStory
        path={path(getLocale())}
        visitor={guest ? 'Signed Out' : 'Signed In'}
        {...(!guest && { accountId: owner, credentialMode: 'session' as const })}
        prepareFixture={prepareFixture}
      />
    ),
  };
}
const saved = (locale: string) => studioHref(locale, id(0));
export const Visitor: Story = {
  render: () => <PageStory path={studioHref(getLocale())} visitor="Signed Out" />,
};
function prepareWriting() {
  const requests = prepareStoryServerRequests();
  const memos = prepareMemos('recent');
  return () => {
    memos();
    requests();
  };
}

function prepareAnswer() {
  const release = prepareWriting();
  const stop = setup('writing', knowledgeCreateAccount);
  return () => {
    stop();
    release();
  };
}

export const WriteFromAnswer: Story = {
  parameters: {
    admitted: ['knowledge_memo.create', 'knowledge_memo.read', 'knowledge_memo.list', 'knowledge_memo.revise'],
  },
  render: () => (
    <PageStory
      path={saved(getLocale())}
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      prepareFixture={prepareAnswer}
    />
  ),
};

export const WriteFromImport: Story = {
  parameters: {
    admitted: ['knowledge_memo.create', 'knowledge_memo.read', 'knowledge_memo.list', 'knowledge_memo.revise'],
  },
  render: () => (
    <PageStory
      path={studioHref(getLocale()) + '?create=1'}
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      prepareFixture={prepareWriting}
    />
  ),
};
export const ReopenImport = visit((locale) => studioHref(locale) + '?create=1');
export const InterruptedImport = visit((locale) => studioHref(locale) + '?create=1', 'lost-create');
export const Library = visit(studioHref);
export const SavedDraft = visit(saved);
export const CompareBranches = visit(saved, 'replies');
export const TranscriptReview = visit(saved, 'transcript');
export const Empty = visit(studioHref, 'empty');
export const FindDrafts = visit(studioHref, 'find');
export const MoreDrafts = visit(studioHref, 'long');
export const Conflict = visit(saved, 'stale');
export const InterruptedSave = visit(saved, 'uncertain');
export const Recipient = visit((locale) => readingHref(locale, source), 'ordinary', true);
export const ContinueBranch = visit((locale) => forkHref(locale, source, 'follow'));

// A sign-in trip cannot carry a local file. Stay must retain the exact projection,
// while clearing the review must release the selection as well as the source.
export const LeaveVisitorReview: Story = {
  ...Visitor,
  tags: ['!dev'],
  play: async ({ canvas, canvasElement }) => {
    const file = await canvas.findByLabelText(m.conversation_file(), {}, { timeout: 15000 });
    await expect(file).not.toHaveAttribute('data-rezics-import');
    await userEvent.upload(file, new File([JSON.stringify(exchange)], 'light.json', { type: 'application/json' }));
    const branch = await canvas.findAllByRole('button', { name: m.conversation_select_branch() }, { timeout: 15000 });
    await expect(canvas.getByRole('checkbox', { name: m.conversation_anonymous() })).toBeChecked();
    await userEvent.click(branch[0]!);
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_local_preview() }));
    const resume = await canvas.findByRole('link', { name: m.conversation_visitor_sign_in() }, { timeout: 15000 });
    await expect(resume).toHaveAttribute('href', websiteSignInHref(studioHref(getLocale()) + '?create=1'));
    await expect(canvas.queryByRole('button', { name: m.conversation_import_open() })).toBeNull();
    await userEvent.click(resume);
    const page = within(canvasElement.ownerDocument.body);
    const leave = await page.findByRole('alertdialog');
    await expect(leave).toHaveTextContent(m.conversation_visitor_leave());
    await userEvent.click(within(leave).getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(resume).toHaveFocus());
    await expect(canvasElement).toHaveTextContent('The beacon flashed twice');
    await expect(canvasElement).not.toHaveTextContent('Both flashes were recorded');
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_import_clear() }));
    const discard = await page.findByRole('alertdialog');
    await userEvent.click(within(discard).getByRole('button', { name: m.conversation_import_clear() }));
    await waitFor(() => expect(canvas.getByLabelText(m.conversation_file())).toHaveFocus());
    await expect(canvasElement).not.toHaveTextContent(exchange.title);
  },
};

// Identical titles and local message IDs cannot establish a shared prompt.
export const CompareExports: Story = {
  ...Visitor,
  play: async ({ canvas }) => {
    const records = ['east', 'west'].map((direction, i) => ({
      ...exchange,
      title: 'Restoring the harbour map',
      source: i ? 'Claude' : 'ChatGPT',
      messages: [
        {
          ...exchange.messages[0]!,
          body: fromMarkdown('Where was the buoy in ' + (1910 + i) + '? >!Notebook number 331.!<'),
        },
        exchange.messages[1],
        {
          ...exchange.messages[2]!,
          body: fromPlainText(
            'Marta placed the buoy ' + (i ? 'six' : 'four') + ' metres ' + direction + ' of the pier.',
          ),
          ...(i && { attachments: [{ title: 'Survey notes', url: 'https://example.invalid/survey' }] }),
        },
      ],
    }));
    const file = await canvas.findByLabelText(m.conversation_file(), {}, { timeout: 15000 });
    await userEvent.upload(file, new File([JSON.stringify(records)], 'survey.json', { type: 'application/json' }));
    await userEvent.type(
      await canvas.findByLabelText(m.conversation_archive_text(), {}, { timeout: 15000 }),
      'metres{Enter}',
    );
    await canvas.findByRole('heading', { name: m.conversation_archive_hits() + ' · 2' });
    for (const n of [1, 2]) {
      await userEvent.click(
        canvas.getByRole('button', {
          name: m.board_compare_action() + ' · #' + n + ' · ' + m.conversation_message() + ' #3',
        }),
      );
    }
    await expect(await canvas.findByRole('heading', { name: m.conversation_compare() })).toBeVisible();
  },
};

import { chooseSelectOptionByName } from '../support/select-option';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import { projectConversation, type Conversation } from '@rezics/document/conversation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { forkHref, readingHref, branchIds } from '../../conversations/addresses';
import { selectedCitation } from '../../conversations/citation';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { Publication } from '../../conversations/publication';
import { Transcript } from '../../conversations/transcript';
import { quotationSha256 } from '../../knowledge/quotation-location';
import { m } from '../../paraglide/messages.js';
import { AppShell } from '../../shell/shell';
import { PageStory, PatternStory } from '../page';
import { getLocale } from '../../paraglide/runtime.js';

const draft: Conversation = {
  version: 'rezics-conversation-v1',
  title: 'Why was the ferry late?',
  participants: [
    { id: 'reporter', kind: 'human', displayName: 'Pilot' },
    { id: 'agent', kind: 'agent', displayName: 'Research assistant' },
    { id: 'crew', kind: 'human', displayName: 'Crew member' },
  ],
  messages: [
    { id: 'question', participantId: 'reporter', body: fromPlainText('What delayed the crossing?') },
    {
      id: 'first',
      participantId: 'agent',
      parentId: 'question',
      body: fromPlainText('Fog closed the harbour.'),
      generation: { sourceModelName: 'Weather model', provenance: 'imported' },
    },
    {
      id: 'second',
      participantId: 'agent',
      parentId: 'question',
      body: fromPlainText('A tide table shows a low tide.'),
      generation: { sourceModelName: 'Navigation model', provenance: 'declared' },
    },
    {
      id: 'reply',
      participantId: 'crew',
      parentId: 'second',
      replyTo: 'first',
      body: fromPlainText('The harbour log records a clear morning.'),
    },
  ],
};
const source = { id: 'a2c9db56-60aa-479c-9df9-913004acbdac', revisionId: '2e0d3ffd-f3a0-4401-ab2f-72a7a56e54ad' };
const meta = {
  title: 'Content/Conversations/Transcript',
  component: Transcript,
  args: { source, conversation: draft },
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story, context) =>
      context.parameters.routed ? (
        <Story />
      ) : context.parameters.local ? (
        <main className="mx-auto max-w-3xl px-4 py-6">
          <Story />
        </main>
      ) : (
        <PatternStory path={'/conversations/' + source.id}>
          <AppShell>
            <div className="mx-auto w-full min-w-0 max-w-3xl px-4 py-6 wrap-anywhere">
              <Story />
            </div>
          </AppShell>
        </PatternStory>
      ),
  ],
} satisfies Meta<typeof Transcript>;
export default meta;
type Story = StoryObj<typeof meta>;

const crossing: Conversation = {
  ...draft,
  edited: true,
  excerpt: true,
  messages: [
    ...draft.messages,
    ...Array.from({ length: 35 }, (_, i) => ({
      id: 'entry-' + i,
      participantId: 'crew',
      body: fromPlainText('Harbour log · ' + (i + 1)),
    })),
    {
      id: 'schedule',
      participantId: 'reporter',
      parentId: 'question',
      body: fromMarkdown('Which tide kept the ferry at the dock? >!The captain disputed the log.!<'),
    },
    {
      id: 'crossing',
      participantId: 'agent',
      parentId: 'schedule',
      replyTo: 'first',
      body: fromPlainText('A tide table shows a low tide.', 'text', () => 'table'),
      generation: { sourceModelName: 'Navigation model', provenance: 'declared' },
    },
    {
      id: 'forecast',
      participantId: 'agent',
      parentId: 'schedule',
      body: fromPlainText('The wind held the water below the predicted level.'),
      generation: { sourceModelName: 'Weather model', provenance: 'imported' },
    },
  ],
};

function receive(hash: string) {
  const address = new URL(window.location.href);
  window.history.replaceState(window.history.state, '', hash);
  return () => window.history.replaceState(window.history.state, '', address);
}

async function receivePassage(words = 'tide') {
  return receive('#message-crossing?block=table&offset=25&length=4&sha256=' + (await quotationSha256(words)));
}

// Serve only the pinned guest read. The route, reader and focus refresh run as in Web.
let withdrawn = false;
function prepareReading() {
  withdrawn = false;
  const previous = globalThis.fetch;
  function read(...[input, init]: Parameters<typeof fetch>) {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.origin !== storyKernelOrigin || method !== 'GET' || url.pathname !== '/v1/conversations/' + source.id)
      return previous(input, init);
    if (withdrawn || url.searchParams.get('revisionId') !== source.revisionId)
      return Promise.resolve(Response.json({ code: 'not_found' }, { status: 404 }));
    return Promise.resolve(
      Response.json({ ...source, conversation: crossing, anonymous: false, edited: true, excerpt: true }),
    );
  }
  globalThis.fetch = Object.assign(read, { preconnect: previous.preconnect });
  return () => {
    if (globalThis.fetch === read) globalThis.fetch = previous;
  };
}

const privateSource = {
  id: '01930000-0000-7002-8000-000000000007',
  revisionId: '01930000-0000-7003-8000-000000000007',
};
const draftWindows: number[] = [];
function prepareDrafts() {
  draftWindows.length = 0;
  const previous = globalThis.fetch;
  function read(...[input, init]: Parameters<typeof fetch>) {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const match = url.pathname.match(/^\/v1\/accounts\/[^/]+\/conversations(?:\/([^/]+))?$/);
    if (url.origin !== storyKernelOrigin || method !== 'GET' || !match) return previous(input, init);
    if (match[1] === privateSource.id)
      return Promise.resolve(
        Response.json({ ...privateSource, conversation: draft, publicationId: null, publicId: null }),
      );
    const page = Number(url.searchParams.get('cursor') ?? 1);
    draftWindows.push(page);
    const item =
      page === 7
        ? { ...privateSource, title: draft.title, messageCount: draft.messages.length }
        : {
            ...privateSource,
            id: '01930000-0000-7002-8000-00000000000' + page,
            title: 'Weather notes ' + page,
            messageCount: 1,
          };
    return Promise.resolve(Response.json({ items: [item], nextCursor: page < 7 ? String(page + 1) : null }));
  }
  globalThis.fetch = Object.assign(read, { preconnect: previous.preconnect });
  return () => {
    if (globalThis.fetch === read) globalThis.fetch = previous;
  };
}

export const PrivateDraftTitle: Story = {
  play: async ({ canvas }) => {
    await canvas.findByText('Weather notes 1');
    const title = await canvas.findByLabelText(m.conversation_workspace_find(), { selector: 'input' });
    await userEvent.type(title, 'ferry{Enter}');
    await userEvent.click(await canvas.findByRole('button', { name: m.search_collection_check_stop() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.search_collection_check_start() }));
    await canvas.findByText(draft.title, {}, { timeout: 6000 });
    await expect(draftWindows.slice(-7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_lookup_title() }));
    await userEvent.click(canvas.getByRole('checkbox'));
    await userEvent.type(canvas.getByRole('searchbox', { name: m.conversation_archive_text() }), 'Fog');
    await userEvent.click(canvas.getByRole('button', { name: m.search_submit() + ' (1)' }));
    const branch = () => canvas.findByRole('button', { name: m.conversation_workspace_branch() + ' #2' });
    await userEvent.click(await branch());
    await userEvent.click(await canvas.findByRole('link', { name: m.conversation_workspace_drafts() }));
    await expect(await branch()).toBeVisible();
    await expect(draftWindows.slice(-2)).toEqual([7, 7]);
  },
  parameters: { routed: true },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId="01930000-0000-7001-8000-000000000001"
      path="/studio/conversations"
      prepareFixture={prepareDrafts}
    />
  ),
};

const latestTitle = 'A revised sailing time';
let draftReads = 0;
let draftCommands = 0;
function prepareChangedDraft() {
  draftReads = 0;
  draftCommands = 0;
  const previous = globalThis.fetch;
  function read(...[input, init]: Parameters<typeof fetch>) {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.origin !== storyKernelOrigin || !url.pathname.includes('/conversations/' + privateSource.id))
      return previous(input, init);
    if (method !== 'GET') {
      draftCommands++;
      return Promise.resolve(Response.json({ code: 'revision_changed' }, { status: 409 }));
    }
    draftReads++;
    const current = draftCommands > 0;
    return Promise.resolve(
      Response.json({
        ...privateSource,
        publicationId: null,
        publicId: null,
        ...(current && { revisionId: '01930000-0000-7003-8000-000000000008' }),
        conversation: current ? { ...draft, title: latestTitle } : draft,
      }),
    );
  }
  globalThis.fetch = Object.assign(read, { preconnect: previous.preconnect });
  return () => {
    if (globalThis.fetch === read) globalThis.fetch = previous;
  };
}

const changedDraft = {
  parameters: { routed: true },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId="01930000-0000-7001-8000-000000000001"
      path={'/studio/conversations?draftId=' + privateSource.id}
      prepareFixture={prepareChangedDraft}
    />
  ),
};

export const ChangedDraft: Story = {
  ...changedDraft,
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.report_more() }));
    await userEvent.click(await page.findByText(m.conversation_discard()));
    await userEvent.click(await canvas.findByRole('button', { name: m.conversation_discard() }));
    await expect(await canvas.findByRole('heading', { name: latestTitle })).toBeVisible();
    await expect(draftReads).toBe(2);
    await expect(draftCommands).toBe(1);
  },
};

export const ChangedDraftWithEdits: Story = {
  ...changedDraft,
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_details() }));
    const details = within(await page.findByRole('dialog'));
    const title = details.getByRole('textbox', { name: m.thread_title_label() });
    await userEvent.clear(title);
    await userEvent.type(title, 'My sailing notes');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(await canvas.findByRole('button', { name: m.conversation_save() }));
    await expect(await canvas.findByText(latestTitle)).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'My sailing notes' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.conversation_workspace_save_copy() })).toBeEnabled();
    await expect(draftReads).toBe(2);
    await expect(draftCommands).toBe(1);
  },
};

const guestReading = {
  parameters: { routed: true },
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={readingHref(getLocale(), source) + window.location.hash}
      prepareFixture={prepareReading}
    />
  ),
};

async function checkRestoredPassage(canvasElement: HTMLElement) {
  const article = canvasElement.querySelector<HTMLElement>('#message-crossing')!;
  const copy = within(article).getByRole('button', { name: m.conversation_cite() });
  await waitFor(() => expect(copy).toBeEnabled());
  await expect(article).toHaveFocus();
  const selection = article.ownerDocument.getSelection();
  await expect(selection?.toString()).toBe('tide');
  await expect(selection?.anchorOffset).toBe(25);
}

export const SharedPassage: Story = {
  ...guestReading,
  beforeEach: () => receivePassage(),
  play: async ({ canvas, canvasElement }) => {
    const parent = await canvas.findByRole('button', { name: /Which tide kept the ferry at the dock/ });
    await expect(parent).toHaveTextContent(m.conversation_parent() + ' #40');
    await expect(parent).not.toHaveTextContent('The captain disputed the log.');
    await expect(canvas.getByRole('button', { name: m.conversation_reply() + ' #2' })).toBeVisible();
    await checkRestoredPassage(canvasElement);
  },
};

export const OmittedParent: Story = {
  args: {
    conversation: projectConversation(crossing, {
      title: draft.title,
      anonymous: true,
      edited: true,
      messageIds: ['first', 'crossing'],
    }),
  },
  beforeEach: () => receive('#message-m2'),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: m.conversation_reply() + ' #1' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: (name) => name.includes(m.conversation_parent()) })).toBeNull();
  },
};

export const UnavailablePassage: Story = {
  ...guestReading,
  beforeEach: () => receivePassage('wind'),
  play: async ({ canvas }) => {
    const notice = await canvas.findByRole('alert');
    await expect(notice).toHaveTextContent(m.quotation_unavailable());
    await expect(notice.closest('article')).toHaveAttribute('id', 'message-crossing');
  },
};

export const ReturnAndWithdrawal: Story = {
  ...guestReading,
  tags: ['!dev'],
  beforeEach: () => receivePassage(),
  play: async ({ canvas, canvasElement }) => {
    const parent = await canvas.findByRole('button', { name: /Which tide kept the ferry at the dock/ });
    await userEvent.click(parent);
    await waitFor(() => expect(canvasElement.querySelector('#message-schedule')).toHaveFocus());
    await userEvent.click(
      canvas.getByRole('button', { name: m.contribute_back() + ' · ' + m.conversation_message() + ' #41' }),
    );
    await checkRestoredPassage(canvasElement);
    withdrawn = true;
    window.dispatchEvent(new Event('focus'));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.conversation_missing());
    await expect(canvas.queryByRole('article')).toBeNull();
  },
};

// An alternate answer can have the same words twice. Its citation must reopen the selected occurrence.
export const AlternateAnswers: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('A tide table shows a low tide.');
    const answer = canvasElement.querySelector<HTMLElement>('#body-second')!;
    const node = answer.ownerDocument.createTreeWalker(answer.querySelector('p')!, NodeFilter.SHOW_TEXT).nextNode()!;
    const selection = answer.ownerDocument.getSelection()!;
    selection.setBaseAndExtent(node, 25, node, 29);
    const url = readingHref(getLocale(), source, 'second');
    const quote = await selectedCitation(answer, url);
    selection.removeAllRanges();
    await expect(quote.startsWith('tide\n' + url + '?block=')).toBe(true);
    await expect(quote).toContain('&offset=25&length=4&sha256=');
    await expect(canvas.getAllByRole('link', { name: m.conversation_fork() })[2]).toHaveAttribute(
      'href',
      forkHref(getLocale(), source, 'second'),
    );
  },
};

// The target is beyond the first window. A directed reply to another answer is not an alternative.
export const DistantAnswers: Story = {
  args: {
    conversation: {
      ...draft,
      messages: [
        ...draft.messages,
        ...Array.from({ length: 36 }, (_, i) => ({
          id: 'entry-' + i,
          participantId: 'crew',
          body: fromPlainText('Harbour log · ' + (i + 1)),
        })),
        {
          id: 'notice',
          participantId: 'agent',
          parentId: 'question',
          body: fromPlainText('The bridge was closed to shipping until noon.'),
          generation: { sourceModelName: 'Port notices', provenance: 'imported' },
        },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const root = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.conversation_compare() + ' (3)' }));
    const dialog = within(await root.findByRole('dialog'));
    const second = await dialog.findByRole('combobox', { name: m.conversation_branch() + ' 2' });
    await chooseSelectOptionByName(second, '#41 · Port notices');
    await expect(dialog.getByText(/The bridge was closed/)).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.conversation_jump() + ' #41' }));
    await waitFor(() => expect(canvasElement.querySelector('#message-notice')).toHaveFocus());
    await expect(canvas.getByRole('link', { name: m.conversation_fork() })).toHaveAttribute(
      'href',
      forkHref(getLocale(), source, 'notice'),
    );
  },
};

export const AnonymousBranch: Story = {
  args: {
    conversation: projectConversation(draft, {
      title: draft.title,
      anonymous: true,
      edited: false,
      messageIds: branchIds(draft.messages, 'reply'),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findAllByRole('article')).toHaveLength(3);
    await expect(canvas.getByText('Navigation model')).toBeVisible();
    await expect(canvasElement).not.toHaveTextContent('Weather model');
    await expect(canvasElement).not.toHaveTextContent(m.conversation_compare());
    await expect(canvasElement).not.toHaveTextContent('Crew member');
    await expect(canvas.queryByRole('button', { name: new RegExp(m.conversation_reply()) })).toBeNull();
    await expect(canvas.getAllByRole('link', { name: m.conversation_fork() })[2]).toHaveAttribute(
      'href',
      forkHref(getLocale(), source, 'm3'),
    );
  },
};

// A pre-upload preview must never send the entire private transcript to the draft command.
const send = fn();
export const LocalExcerpt: Story = {
  parameters: { local: true },
  render: () => <Publication source={{ local: draft }} disabled={false} send={send} cancel={() => {}} />,
  play: async ({ canvasElement }) => {
    send.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getAllByRole('button', { name: m.conversation_select_branch() })[1]!);
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_local_preview() }));
    await expect(send).not.toHaveBeenCalled();
    await expect(canvas.getAllByRole('article')).toHaveLength(2);
    await expect(canvasElement).not.toHaveTextContent('Pilot');
    await expect(canvasElement).not.toHaveTextContent('Weather model');
    await expect(canvasElement).not.toHaveTextContent(m.conversation_compare());
    await expect(canvas.queryByRole('button', { name: m.conversation_publish() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_save_excerpt() }));
    await expect(send).toHaveBeenCalledTimes(1);
    await expect(send).toHaveBeenCalledWith({
      kind: 'create',
      conversation: projectConversation(draft, {
        title: draft.title,
        anonymous: true,
        edited: false,
        messageIds: ['question', 'second'],
      }),
    });
  },
};

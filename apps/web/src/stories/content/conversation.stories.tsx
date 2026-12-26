import { selectSharedOption } from '../support/shared-select-interaction';
import { fromPlainText } from '@rezics/document';
import { projectConversation, type Conversation } from '@rezics/document/conversation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { forkHref, readingHref, branchIds } from '../../conversations/addresses';
import { selectedCitation } from '../../conversations/citation';
import { Publication } from '../../conversations/publication';
import { Transcript } from '../../conversations/transcript';
import { m } from '../../paraglide/messages.js';
import { AppShell } from '../../shell/shell';
import { PatternStory } from '../page';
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
      context.parameters.local ? (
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
    await selectSharedOption(second, '#41 · Port notices');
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

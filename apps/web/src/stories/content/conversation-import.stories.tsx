import { fromPlainText } from '@rezics/document';
import type { Conversation } from '@rezics/document/conversation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { layout } from '../../conversations/common';
import { ImportForm } from '../../conversations/import-form';
import { m } from '../../paraglide/messages.js';
import { AuthoringDepartureBoundary } from '../../threads/authoring-departure';

const start = fn();
const meta = {
  title: 'Content/Conversations/Import',
  component: ImportForm,
  args: { start },
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <main className={layout}>
        <AuthoringDepartureBoundary>
          <Story />
        </AuthoringDepartureBoundary>
      </main>
    ),
  ],
} satisfies Meta<typeof ImportForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LocalFiles: Story = {};

function fileInput(canvas: HTMLElement) {
  return waitFor(() => {
    const input = canvas.querySelector<HTMLInputElement>('input[data-rezics-import="ready"]:enabled');
    if (!input) throw new Error('Waiting for the local file receiver.');
    return input;
  });
}

function exportFile(data: unknown, name = 'conversations.json') {
  return new File([JSON.stringify(data)], name, { type: 'application/json' });
}

function tideTable(number: number) {
  return {
    title: 'Harbour report',
    current_node: 'east',
    mapping: {
      prompt: {
        parent: null,
        message: { author: { role: 'user' }, content: { content_type: 'text', parts: ['Which pier, Marta?'] } },
      },
      west: {
        parent: 'prompt',
        message: {
          author: { role: 'assistant' },
          content: { content_type: 'text', parts: ['Private landing instructions'] },
        },
      },
      east: {
        parent: 'prompt',
        message: {
          author: { role: 'assistant' },
          metadata: { model_slug: 'Pilot' },
          content: { content_type: 'text', parts: ['Marta, use pier ' + number + '.'] },
        },
      },
    },
  };
}

export const PartialArchive: Story = {
  play: async ({ canvas, canvasElement }) => {
    const siblings = Array.from({ length: 15 }, (_, i) => {
      const item = tideTable(i + 1);
      const reply = item.mapping.west.message;
      reply.content.parts = ['Private landing instructions for boat ' + (i + 1)];
      return {
        ...item,
        mapping: {
          ...item.mapping,
          west: { ...item.mapping.west, message: { ...reply, create_time: Date.UTC(2025, 3, i + 1, 10) / 1000 } },
        },
      };
    });
    const unreadable = new File([new Uint8Array([0xff])], 'truncated.json');
    await userEvent.upload(await fileInput(canvasElement), [exportFile([{}, ...siblings]), unreadable]);
    await userEvent.click(
      await canvas.findByRole('button', { name: m.library_import_numbered_page({ number: 2 }) }, { timeout: 15000 }),
    );
    await expect(await canvas.findByRole('button', { name: /Marta, use pier 14\./ })).toBeVisible();
    await userEvent.type(canvas.getByLabelText(m.conversation_archive_text()), 'landing{Enter}');
    await canvas.findByRole('heading', { name: m.conversation_archive_hits() + ' · 15' });
    await userEvent.click(canvas.getByRole('button', { name: m.library_import_numbered_page({ number: 2 }) }));
    const other = await canvas.findByRole('button', { name: /#14.*Private landing/ });
    await userEvent.click(other);
    await expect(await canvas.findByRole('button', { name: m.conversation_local_preview() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_archive_select({ number: '2' }) }));
    await expect(canvas.getByRole('checkbox', { name: m.conversation_include({ number: '3' }) })).not.toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: m.conversation_include({ number: '2' }) })).toBeChecked();
  },
};

// An omitted sibling must never reach an unsaved draft, even when its ID
// would collide with the ID assigned to the selected anonymous answer.
export const CurrentBranch: Story = {
  tags: ['!dev'],
  play: async ({ canvas, canvasElement }) => {
    start.mockClear();
    await userEvent.upload(await fileInput(canvasElement), exportFile(tideTable(14)));
    await expect(
      await canvas.findByRole('checkbox', { name: m.conversation_include({ number: '2' }) }, { timeout: 15000 }),
    ).not.toBeChecked();
    await userEvent.click(canvas.getByText(m.conversation_import_options()));
    await userEvent.click(canvas.getByRole('checkbox', { name: m.conversation_anonymous() }));
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_redaction() }));
    await userEvent.type(canvas.getByLabelText(m.conversation_import_literal()), 'Marta');
    await userEvent.type(canvas.getByLabelText(m.conversation_replace()), 'crew');
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_local_preview() }));
    const open = await canvas.findByRole('button', { name: m.conversation_import_open() }, { timeout: 15000 });
    await expect(start).not.toHaveBeenCalled();
    await expect(canvasElement).not.toHaveTextContent('Marta');
    await userEvent.click(open);
    await expect(start).toHaveBeenCalledTimes(1);
    const copy: Conversation = start.mock.calls[0]![0];
    await expect(JSON.stringify(copy)).not.toContain('Private landing');
    await expect(copy).toMatchObject({
      excerpt: true,
      edited: true,
      messages: [
        { id: 'm1', participantId: 'p1' },
        {
          id: 'm2',
          parentId: 'm1',
          participantId: 'p2',
          generation: { sourceModelName: 'Pilot', provenance: 'imported' },
        },
      ],
    });
    await expect(JSON.stringify(copy)).toContain('crew, use pier 14.');
  },
};

// Connect can send an already edited selection with a reply off the branch
// and a silent addressee. Opening that file must not silently reproject it.
export const ReviewedFile: Story = {
  tags: ['!dev'],
  play: async ({ canvas, canvasElement }) => {
    start.mockClear();
    const record: Conversation = {
      version: 'rezics-conversation-v1',
      title: 'Harbour log',
      edited: true,
      excerpt: true,
      participants: [
        { id: 'pilot', kind: 'human', displayName: 'Lee' },
        { id: 'keeper', kind: 'human', displayName: 'Lee' },
        { id: 'observer', kind: 'unknown', displayName: 'Coastguard' },
      ],
      messages: [
        { id: 'ask', participantId: 'pilot', body: fromPlainText('May I dock?') },
        { id: 'west', parentId: 'ask', participantId: 'keeper', body: fromPlainText('The west pier has closed.') },
        {
          id: 'east',
          parentId: 'ask',
          replyTo: 'west',
          participantId: 'pilot',
          addressedTo: ['observer'],
          body: fromPlainText('I will try the east pier.'),
        },
      ],
    };
    const input = await fileInput(canvasElement);
    const transfer = new DataTransfer();
    transfer.items.add(exportFile(record, 'reviewed.json'));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const select = await canvas.findByRole('button', { name: m.conversation_import_all() }, { timeout: 15000 });
    await expect(start).not.toHaveBeenCalled();
    await expect(canvas.getByRole('button', { name: m.conversation_local_preview() })).toBeDisabled();
    await userEvent.click(select);
    await userEvent.click(canvas.getByRole('button', { name: m.conversation_local_preview() }));
    const open = await canvas.findByRole('button', { name: m.conversation_import_open() }, { timeout: 15000 });
    await expect(start).not.toHaveBeenCalled();
    await userEvent.click(open);
    await expect(start).toHaveBeenCalledWith(record, false);
  },
};

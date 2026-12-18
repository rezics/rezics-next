import { useEditorStoryCopy } from '../stories/writing/editor-copy.ts';
import { hiddenPhrase, spoilerDraft } from '../stories/writing/inline-spoiler.ts';
import { selectEditorText } from '../test/editor-selection.ts';
import type { DocumentSnapshot } from '@rezics/document';
import { checkDocument, fromPlainText } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
import { RichTextEditor, type RichTextEditorProps } from './rich-text-editor.tsx';
import { DocumentBody } from './document-body.tsx';

function SnapshotEditor({
  value: initial,
  onChange,
  placeholder,
  showPreview,
  ...args
}: RichTextEditorProps & { showPreview?: boolean }) {
  const copy = useEditorStoryCopy();
  const [value, setValue] = useState(initial);
  const editor = (
    <RichTextEditor
      {...copy}
      {...args}
      placeholder={placeholder ?? copy.placeholder}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
  if (!showPreview) return editor;
  return (
    <div className="space-y-6">
      <section aria-label="Reading preview" className="space-y-2">
        <h2 className="font-semibold">Reading preview</h2>
        <DocumentBody document={value} className="mx-0" />
      </section>
      <section className="space-y-2 border-t pt-5">
        <h2 className="font-semibold">{args.label}</h2>
        {editor}
      </section>
    </div>
  );
}

function lastSnapshot(onChange: RichTextEditorProps['onChange']) {
  return mocked(onChange).mock.lastCall?.[0];
}

function checkedSnapshot({ onChange, value }: RichTextEditorProps): DocumentSnapshot {
  const snapshot = lastSnapshot(onChange) ?? value;
  expect(checkDocument(snapshot)).toBe(true);
  return snapshot;
}

const meta = {
  title: 'Editor/Writing/Rich Text Editor',
  component: RichTextEditor,
  tags: ['autodocs', 'api-owner'],
  render: (args) => <SnapshotEditor {...args} />,
  args: {
    value: fromPlainText(''),
    label: 'A post',
    preset: 'writing',
    toolbar: 'auto',
    onChange: fn<RichTextEditorProps['onChange']>().mockName('onChange'),
    onSnapshotPending: fn<NonNullable<RichTextEditorProps['onSnapshotPending']>>().mockName('onSnapshotPending'),
  },
  argTypes: {
    label: { control: 'text', description: 'Accessible name for the editable field.' },
    placeholder: { control: 'text', description: 'Prompt displayed in an empty editor.' },
    value: {
      control: false,
      description: 'The initial validated source document, with either a text or blocks profile.',
    },
    preset: {
      options: ['writing', 'knowledge', 'compact'],
      control: 'select',
      description: 'Selects the authoring tools. The document profile comes from the value snapshot.',
    },
    toolbar: { options: ['auto', 'always', 'never'], control: 'inline-radio', description: 'Toolbar visibility.' },
    readOnly: { control: 'boolean', description: 'Make the saved draft available for review without editing.' },
    onChange: {
      control: false,
      description: 'Receives a validated snapshot after typing settles or the editor blurs.',
    },
    onSnapshotPending: {
      control: false,
      description: 'Invalidates the previous snapshot synchronously, before the next validated onChange.',
    },
  },
  parameters: {
    layout: 'padded',
    controls: { include: ['label', 'placeholder', 'preset', 'toolbar', 'readOnly'] },
    docs: {
      description: {
        component: [
          'Use Rich Text Editor in a reply, chapter or knowledge document. Keep the latest valid snapshot in the host.',
          '',
          '| Field | Use |',
          '| --- | --- |',
          '| Text profile | Text-first authoring with headings, quotations and inline formatting. |',
          '| Blocks profile | Structured authoring and block identities for reordering and richer content. |',
          '| Snapshot callbacks | Invalidate stale submit state on pending, then accept onChange when the snapshot validates. |',
          '',
          'Try the Blocks Profile and Labelled Field stories. The Japanese Draft keeps the original script and mixed Latin text at either viewport.',
        ].join('\n'),
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="min-h-56 bg-background p-6 font-sans text-foreground">
        <div className="mx-auto max-w-2xl">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<RichTextEditorProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TextProfile: Story = {
  args: { label: 'Text profile post' },
};

export const InlineSpoiler: Story = {
  args: { value: spoilerDraft, label: 'Book review draft', toolbar: 'always' },
  render: (args) => <SnapshotEditor {...args} showPreview />,
  parameters: {
    docs: {
      description: {
        story:
          'Click the blurred phrase in the draft or the reading preview. Each reveals independently. ' +
          'Select words in the draft and choose Spoiler from Commands to change what readers see.',
      },
    },
  },
};

export const EditInlineSpoiler: Story = {
  ...InlineSpoiler,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const editor = await canvas.findByRole('textbox', { name: args.label });
    const preview = within(canvas.getByRole('region', { name: 'Reading preview' }));
    await userEvent.click(preview.getByRole('button', { name: 'Reveal spoiler' }));
    await expect(preview.getByText(hiddenPhrase, { selector: '.document-spoiler-revealed' })).toBeVisible();
    await expect(editor.querySelector('[data-slot="editor-spoiler-mask"]')).toHaveTextContent(hiddenPhrase);
    await selectEditorText(editor, 'Mara');
    await userEvent.keyboard('Nora');
    await waitFor(() => expect(preview.getByText(/Nora finally learns/)).toBeInTheDocument());
    await expect(preview.getByRole('button', { name: 'Reveal spoiler' })).toHaveTextContent(hiddenPhrase);
  },
};

export const ConvertTextProfileShortcuts: Story = {
  ...TextProfile,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: 'Text profile post' });
    await userEvent.type(textbox, '## A text heading{Enter}> A text quote');
    await waitFor(() => {
      const current = lastSnapshot(args.onChange);
      expect(current?.doc.content?.[0]?.content?.[0]?.text).toBe('A text heading');
      expect(current?.doc.content?.[1]?.content?.[0]?.content?.[0]?.text).toBe('A text quote');
    });
    const snapshot = checkedSnapshot(args);
    expect(snapshot.profile).toBe('text');
    expect(snapshot.doc.content?.[0]?.type).toBe('heading');
    expect(snapshot.doc.content?.[0]?.attrs?.level).toBe(2);
    expect(snapshot.doc.content?.[1]?.type).toBe('blockquote');
  },
};

export const TextProfileLimits: Story = {
  args: { label: 'Limited post', maxLength: 8 },
};

export const RespectTextLimit: Story = {
  ...TextProfileLimits,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: 'Limited post' });
    await userEvent.type(textbox, '123456789');
    await waitFor(() => expect(lastSnapshot(args.onChange)?.doc.content?.[0]?.content?.[0]?.text).toBe('12345678'));
    expect(checkedSnapshot(args).profile).toBe('text');
  },
};

export const BlocksProfile: Story = {
  args: { label: 'Blocks profile post', value: fromPlainText('', 'blocks'), preset: 'knowledge' },
};

export const ConvertBlocksHeading: Story = {
  ...BlocksProfile,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: 'Blocks profile post' });
    await userEvent.type(textbox, '## A blocks heading ');
    await waitFor(() => expect(lastSnapshot(args.onChange)?.doc.content?.[0]?.type).toBe('heading'));
    const snapshot = checkedSnapshot(args);
    expect(snapshot.profile).toBe('blocks');
    expect(snapshot.doc.content?.[0]?.type).toBe('heading');
    expect(snapshot.doc.content?.[0]?.attrs?.level).toBe(2);
  },
};

export const ReorderedBlocks: Story = {
  args: { label: 'Reordered blocks', value: fromPlainText('First unit\nSecond unit', 'blocks') },
};

export const KeepBlockIdsAfterMove: Story = {
  ...ReorderedBlocks,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: 'Reordered blocks' });
    const units = Array.from(textbox.querySelectorAll<HTMLElement>(':scope > [data-id]'));
    expect(units).toHaveLength(2);
    expect(units.map((unit) => unit.textContent?.trim())).toEqual(['First unit', 'Second unit']);
    const originalIds = args.value.doc.content?.map((node) => node.attrs?.id);
    expect(originalIds).toHaveLength(2);

    const first = units[0]!;
    const second = units[1]!;
    const firstBounds = first.getBoundingClientRect();
    const secondBounds = second.getBoundingClientRect();
    const dropY = secondBounds.bottom - 1;
    const dataTransfer = new DataTransfer();
    first.dispatchEvent(
      new DragEvent('dragstart', {
        bubbles: true,
        cancelable: true,
        dataTransfer,
        clientX: firstBounds.left + 2,
        clientY: firstBounds.top + 1,
      }),
    );
    const dragOver = new DragEvent('dragover', {
      bubbles: true,
      cancelable: true,
      dataTransfer,
      clientX: secondBounds.left + secondBounds.width / 2,
      clientY: dropY,
    });
    second.dispatchEvent(dragOver);
    const drop = new DragEvent('drop', {
      bubbles: true,
      cancelable: true,
      dataTransfer,
      clientX: secondBounds.left + secondBounds.width / 2,
      clientY: dropY,
    });
    second.dispatchEvent(drop);

    await waitFor(() => {
      const moved = checkedSnapshot(args);
      const movedIds = moved.doc.content?.map((node) => node.attrs?.id);
      const expectedIds = [originalIds![1], originalIds![0]];
      if (JSON.stringify(movedIds) !== JSON.stringify(expectedIds)) {
        throw new Error(
          `Block move did not retain its IDs: ${JSON.stringify({
            originalIds,
            movedIds,
            content: moved.doc.content,
            firstBounds: {
              top: firstBounds.top,
              bottom: firstBounds.bottom,
              left: firstBounds.left,
              right: firstBounds.right,
            },
            secondBounds: {
              top: secondBounds.top,
              bottom: secondBounds.bottom,
              left: secondBounds.left,
              right: secondBounds.right,
            },
            dropY,
            dragOverPrevented: dragOver.defaultPrevented,
            dropPrevented: drop.defaultPrevented,
            clipboardTypes: Array.from(dataTransfer.types),
          })}`,
        );
      }
      expect(new Set(movedIds).size).toBe(movedIds?.length);
    });
  },
};

export const MarkdownShortcuts: Story = {
  args: { label: 'Markdown post', value: fromPlainText('', 'blocks') },
};

export const WriteBoldWithMarkdown: Story = {
  ...MarkdownShortcuts,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: 'Markdown post' });
    await userEvent.type(textbox, '**bold words**');
    await waitFor(() => expect(lastSnapshot(args.onChange)?.doc.content?.[0]?.content?.[0]?.text).toBe('bold words'));
    const snapshot = checkedSnapshot(args);
    expect(snapshot.doc.content?.[0]?.content?.[0]?.marks?.[0]?.type).toBe('bold');
  },
};

export const PasteSanitized: Story = {
  args: { label: 'Pasted post', value: fromPlainText('', 'blocks') },
};

export const KeepSafePastedContent: Story = {
  ...PasteSanitized,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: 'Pasted post' });
    await userEvent.click(textbox);

    const clipboard = new DataTransfer();
    clipboard.setData(
      'text/html',
      '<p onclick="run()" style="color:#991b1b;background-color:#ffffff">Safe <a href="javascript:run()">unsafe link</a> <a href="https://example.com">site</a></p><script>attack()</script><style>.secret{color:red}</style>',
    );
    clipboard.setData('text/plain', 'Safe unsafe link site');
    await userEvent.paste(clipboard);

    await waitFor(() => expect(lastSnapshot(args.onChange)).toBeDefined());
    const snapshot = checkedSnapshot(args);
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('attack');
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('onclick');
    expect(serialized).not.toContain('javascript:');
    expect(serialized).toContain('https://example.com');
  },
};

export const LabelledField: Story = {
  args: { label: 'Reply to Mira', compact: true, preset: 'compact' },
};

export const WriteIntoLabelledReply: Story = {
  ...LabelledField,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: 'Reply to Mira' });
    await userEvent.type(textbox, 'Thanks for sharing this.');
    await waitFor(() =>
      expect(lastSnapshot(args.onChange)?.doc.content?.[0]?.content?.[0]?.text).toBe('Thanks for sharing this.'),
    );
    checkedSnapshot(args);
  },
};

export const ReadOnly: Story = {
  args: { label: 'Saved reply', value: fromPlainText('A saved reply.'), readOnly: true },
};

export const RejectPasteInReadOnly: Story = {
  ...ReadOnly,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: 'Saved reply' });
    expect(textbox).toHaveAttribute('aria-readonly', 'true');
    await userEvent.click(textbox);
    await userEvent.paste(' Changed');
    expect(textbox).toHaveTextContent('A saved reply.');
    await expect(args.onSnapshotPending).not.toHaveBeenCalled();
    await expect(args.onChange).not.toHaveBeenCalled();
    const snapshot = checkedSnapshot(args);
    expect(snapshot.doc.content?.[0]?.content?.[0]?.text).toBe('A saved reply.');
  },
};

const japaneseOpening = 'アーカイブの入口はまだ開いている。Mira はノートを手に取った。';
const japaneseAddition = '次のページには図書館の地図がある。';

export const JapaneseDraft: Story = {
  args: {
    label: '章の下書き',
    lang: 'ja',
    placeholder: '章の本文を書く',
    value: fromPlainText(japaneseOpening),
  },
};

export const PublishJapaneseDraftSnapshot: Story = {
  ...JapaneseDraft,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvas, args }) {
    const textbox = canvas.getByRole('textbox', { name: args.label });
    await expect(textbox).toHaveAttribute('lang', 'ja');
    await expect(textbox).toHaveTextContent(japaneseOpening);
    // The synthetic End key cannot position the caret in ProseMirror's nested paragraphs.
    textbox.focus();
    const doc = textbox.ownerDocument;
    const paragraph = within(textbox).getByText(japaneseOpening);
    doc.getSelection()!.collapse(paragraph.firstChild, japaneseOpening.length);
    doc.dispatchEvent(new Event('selectionchange'));
    await userEvent.paste(japaneseAddition);
    await expect(args.onSnapshotPending).toHaveBeenCalled();
    await waitFor(() =>
      expect(lastSnapshot(args.onChange)?.doc.content?.[0]?.content?.[0]?.text).toBe(
        japaneseOpening + japaneseAddition,
      ),
    );
    const snapshot = checkedSnapshot(args);
    expect(snapshot.profile).toBe('text');
    const pending = mocked(args.onSnapshotPending!).mock.invocationCallOrder[0]!;
    const changed = mocked(args.onChange).mock.invocationCallOrder[0]!;
    expect(pending).toBeLessThan(changed);
  },
};

import { documentVersion, fromMarkdown, normalizeDocument } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { EditorStoryHost } from '../stories/writing/editor-story-host.tsx';
import { DocumentBody } from './document-body.tsx';
import { RichTextEditor } from './rich-text-editor.tsx';

const draft = normalizeDocument({
  version: documentVersion,
  profile: 'blocks',
  doc: {
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { id: 'prose' }, content: [{ type: 'text', text: 'Original passage x^2^' }] },
      {
        type: 'extensionBlock',
        attrs: { id: 'component', definition: 'review', version: '1', payload: { exact: 1 }, fallback: 'Opaque note' },
      },
    ],
  },
});

function Demo() {
  const [value, setValue] = useState(draft);
  const [hostSubmissions, setHostSubmissions] = useState(0);
  return (
    <form
      className="mx-auto max-w-4xl"
      onSubmit={(event) => {
        event.preventDefault();
        setHostSubmissions((count) => count + 1);
      }}
    >
      <RichTextEditor preset="knowledge" value={value} onChange={setValue} label="Source review editor" />
      <section aria-label="Reader snapshot">
        <DocumentBody document={value} />
      </section>
      <output aria-label="Host submission count">{hostSubmissions}</output>
    </form>
  );
}

const meta = { title: 'Editor/Writing/Block Markdown', render: () => <Demo /> } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const fieldNotes = fromMarkdown(
  [
    '# Water samples',
    'Each bottle holds 250 mL. Record the **sample depth** in metres.',
    '```js\nconst litres = bottles * 0.25;\n```',
    '> Label the bottle before opening it.',
  ].join('\n\n'),
  'blocks',
);

export const FieldNotes: Story = {
  name: 'Edit a paragraph or code fence',
  render: () => <EditorStoryHost preset="knowledge" initialDocument={fieldNotes} label="Water samples" />,
};

export const ExactSelectedBlock: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = within(canvas.getByRole('textbox', { name: 'Source review editor' }));
    const reader = within(canvas.getByRole('region', { name: 'Reader snapshot' }));
    await userEvent.click(editor.getByText('Original passage x^2^'));
    await userEvent.click(canvas.getByRole('button', { name: 'More tools' }));
    const open = canvas.getByRole('button', { name: 'Edit block Markdown' });
    await userEvent.click(open);
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit block Markdown' }));
    const field = dialog.getByRole('textbox', { name: 'Block Markdown source' });
    const scripts = dialog.getByRole('checkbox', { name: 'Enable ^superscript^ and ~subscript~ before editing' });
    await expect(scripts).not.toBeChecked();
    await expect(field).toHaveValue('Original passage x^2^');
    await userEvent.clear(field);
    await userEvent.type(field, '# Unsupported block type');
    await userEvent.click(dialog.getByRole('button', { name: 'Apply' }));
    await expect(dialog.getByRole('alert')).toHaveTextContent('No changes were applied.');
    await expect(field).toHaveValue('# Unsupported block type');
    await expect(field).toHaveFocus();
    await expect(reader.getByText('Original passage x^2^')).toBeVisible();
    await expect(scripts).toHaveAttribute('aria-disabled', 'true');
    await userEvent.clear(field);
    await userEvent.type(field, 'Original passage x^2^');
    await userEvent.click(scripts);
    await expect(field).toHaveValue('Original passage x\\^2\\^');
    await userEvent.clear(field);
    await userEvent.type(field, 'New **passage** x\\^2\\^ H~2~O y^3^');
    await userEvent.click(dialog.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(reader.getByText('passage', { exact: true }).tagName).toBe('STRONG'));
    await expect(reader.getByText('2', { selector: 'sub' })).toBeVisible();
    await expect(reader.getByText('3', { selector: 'sup' })).toBeVisible();
    await expect(canvas.getByRole('region', { name: 'Reader snapshot' })).toHaveTextContent('x^2^');
    await expect(reader.getByText('Opaque note')).toBeVisible();
    await expect(canvas.getByLabelText('Host submission count')).toHaveTextContent('0');

    await userEvent.click(open);
    const reopened = within(await screen.findByRole('dialog', { name: 'Edit block Markdown' }));
    const optIn = reopened.getByRole('checkbox', { name: 'Enable ^superscript^ and ~subscript~ before editing' });
    await expect(optIn).not.toBeChecked();
    await expect(reopened.queryByRole('textbox', { name: 'Block Markdown source' })).not.toBeInTheDocument();
    await userEvent.click(optIn);
    const reopenedField = reopened.getByRole('textbox', { name: 'Block Markdown source' });
    await expect(reopenedField).toHaveValue('New **passage** x\\^2\\^ H~2~O y^3^');
    await userEvent.click(reopened.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit block Markdown' })).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(await reader.findByText('Original passage x^2^')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Redo' }));
    await expect(await reader.findByText('3', { selector: 'sup' })).toBeVisible();
  },
};

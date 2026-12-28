import { documentVersion, fromMarkdown, normalizeDocument } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { EditorStoryHost } from '../stories/writing/editor-story-host.tsx';
import { DocumentBody } from './document-body.tsx';
import { editorSourceLabels } from './editor-workbench-labels.ts';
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

const notes = fromMarkdown(
  [
    '# Water samples',
    'Each bottle holds 250 mL. Record the **sample depth** in metres.',
    '```js\nconst litres = bottles * 0.25;\n```',
    '> Label the bottle before opening it.',
  ].join('\n\n'),
  'blocks',
);

const fieldNotes = normalizeDocument({
  ...notes,
  doc: {
    type: 'doc',
    content: [
      ...notes.doc.content!,
      {
        type: 'paragraph',
        attrs: { id: 'sample-volume' },
        content: [
          { type: 'text', text: 'H' },
          { type: 'text', text: '2', marks: [{ type: 'subscript' }] },
          { type: 'text', text: 'O at 4 °C · 250 cm' },
          { type: 'text', text: '3', marks: [{ type: 'superscript' }] },
        ],
      },
    ],
  },
});

export const FieldNotes: Story = {
  name: 'Edit a paragraph or code fence',
  render: () => <EditorStoryHost preset="knowledge" initialDocument={fieldNotes} label="Water samples" />,
};

const crossing = fromMarkdown('## First survey\n\nThe water rose before dawn.\n\nTomorrow we return to the pier.');
const inProgress = normalizeDocument({
  ...crossing,
  doc: {
    type: 'doc',
    content: [
      ...crossing.doc.content!.slice(0, 2),
      { type: 'paragraph', attrs: { id: 'survey-notes' } },
      crossing.doc.content![2]!,
    ],
  },
});

export const SurveyInProgress: Story = {
  name: 'Insert Markdown into a report',
  render: () => <EditorStoryHost preset="writing" initialDocument={inProgress} label="Return crossing" />,
};

export const ExactSelectedBlock: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = within(canvas.getByRole('textbox', { name: 'Source review editor' }));
    const snapshot = canvas.getByRole('region', { name: 'Reader snapshot' });
    const reader = within(snapshot);
    await userEvent.click(editor.getByText('Original passage x^2^'));
    await userEvent.click(canvas.getByRole('button', { name: 'More tools' }));
    const open = canvas.getByRole('button', { name: 'Edit block Markdown' });
    await userEvent.click(open);
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit block Markdown' }));
    const field = dialog.getByRole('textbox', { name: 'Block Markdown source' });
    const scripts = dialog.getByRole('checkbox', { name: editorSourceLabels.sourceScripts });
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
    const source = 'New **passage** x\\^2\\^ H~2~O y^3^';
    await userEvent.type(field, source);
    await userEvent.click(dialog.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(reader.getByText('passage', { exact: true }).tagName).toBe('STRONG'));
    await expect(reader.getByText('2', { selector: 'sub' })).toBeVisible();
    await expect(reader.getByText('3', { selector: 'sup' })).toBeVisible();
    await expect(snapshot).toHaveTextContent('x^2^');
    await expect(reader.getByText('Opaque note')).toBeVisible();
    await expect(canvas.getByLabelText('Host submission count')).toHaveTextContent('0');

    await userEvent.click(open);
    const beforeCancel = snapshot.textContent;
    const reopened = within(await screen.findByRole('dialog', { name: 'Edit block Markdown' }));
    const mode = reopened.getByRole('checkbox', { name: editorSourceLabels.sourceScripts });
    await expect(reopened.getByText(editorSourceLabels.sourceScriptsRequired)).toBeVisible();
    await expect(mode).toBeChecked();
    await expect(reopened.getByRole('textbox')).toHaveValue(source);
    const apply = reopened.getByRole('button', { name: 'Apply' });
    await expect(apply).toBeEnabled();
    await userEvent.click(mode);
    await expect(mode).not.toBeChecked();
    await expect(apply).toBeDisabled();
    await expect(reopened.queryByRole('textbox', { name: 'Block Markdown source' })).not.toBeInTheDocument();
    await userEvent.click(mode);
    const reopenedField = reopened.getByRole('textbox', { name: 'Block Markdown source' });
    await expect(reopenedField).toHaveValue(source);
    await userEvent.clear(reopenedField);
    await userEvent.type(reopenedField, 'Changed draft');
    await expect(mode).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(reopened.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit block Markdown' })).toBeNull());
    await expect(snapshot.textContent).toBe(beforeCancel);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(await reader.findByText('Original passage x^2^')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Redo' }));
    await expect(await reader.findByText('3', { selector: 'sup' })).toBeVisible();
  },
};

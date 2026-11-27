import { documentVersion, normalizeDocument } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { DocumentBody } from './document-body.tsx';
import { RichTextEditor } from './rich-text-editor.tsx';

const draft = normalizeDocument({
  version: documentVersion,
  profile: 'blocks',
  doc: {
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { id: 'prose' }, content: [{ type: 'text', text: 'Original passage' }] },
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

export const ExactSelectedBlock: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = within(canvas.getByRole('textbox', { name: 'Source review editor' }));
    const reader = within(canvas.getByRole('region', { name: 'Reader snapshot' }));
    const open = canvas.getByRole('button', { name: 'Edit block Markdown' });
    await userEvent.click(editor.getByText('Original passage'));
    await userEvent.click(open);
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit block Markdown' }));
    const field = dialog.getByRole('textbox', { name: 'Block Markdown source' });
    await expect(field).toHaveValue('Original passage');
    await userEvent.clear(field);
    await userEvent.type(field, '# Unsupported block type');
    await userEvent.click(dialog.getByRole('button', { name: 'Apply' }));
    await expect(dialog.getByRole('alert')).toHaveTextContent('No changes were applied.');
    await expect(field).toHaveValue('# Unsupported block type');
    await expect(reader.getByText('Original passage')).toBeVisible();
    await userEvent.clear(field);
    await userEvent.type(field, 'New **passage**');
    await userEvent.click(dialog.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(reader.getByText('passage', { exact: true }).tagName).toBe('STRONG'));
    await expect(reader.getByText('Opaque note')).toBeVisible();
    await expect(canvas.getByLabelText('Host submission count')).toHaveTextContent('0');
  },
};

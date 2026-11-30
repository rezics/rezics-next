import { checkDocument, documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { selectEditorText } from '../test/editor-selection';
import { RichTextEditor } from './rich-text-editor';

const initial = fromPlainText('I like this book.');
let snapshot: DocumentSnapshot = initial;

function EmojiWriting() {
  const [value, setValue] = useState(initial);
  return (
    <RichTextEditor
      compact
      label="Emoji writing"
      lang="ja"
      value={value}
      onChange={(next) => {
        snapshot = next;
        setValue(next);
      }}
    />
  );
}

const meta = {
  title: 'Editor/Writing/Emoji Picker',
  component: EmojiWriting,
} satisfies Meta<typeof EmojiWriting>;
export default meta;
type Story = StoryObj<typeof meta>;

export const UnicodeAtSelection: Story = {
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const page = within(document.body);
    const editor = canvas.getByRole('textbox', { name: 'Emoji writing' });
    const insert = canvas.getByRole('button', { name: 'Insert emoji' });
    await selectEditorText(editor, 'like');

    await userEvent.click(insert);
    let dialog = await page.findByRole('dialog', { name: 'Insert emoji' });
    await userEvent.type(await within(dialog).findByRole('searchbox', { name: 'Search emoji' }), 'red heart');
    await userEvent.click(await within(dialog).findByRole('gridcell', { name: /^red heart$/ }));
    await waitFor(() => {
      expect(editor).toHaveFocus();
      expect(documentText(snapshot)).toBe('I ❤️ this book.');
    });
    expect(checkDocument(snapshot)).toBe(true);
    expect(snapshot.doc.content?.[0]?.attrs?.id).toBe(initial.doc.content?.[0]?.attrs?.id);

    await userEvent.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(documentText(snapshot)).toBe('I like this book.'));
    await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    await waitFor(() => expect(documentText(snapshot)).toBe('I ❤️ this book.'));

    await selectEditorText(editor, 'book');
    await userEvent.click(canvas.getByRole('button', { name: 'Commands' }));
    const commands = await page.findByRole('dialog', { name: 'Commands' });
    await userEvent.type(within(commands).getByRole('combobox', { name: 'Search available commands' }), 'emoji');
    await userEvent.click(within(commands).getByRole('option', { name: 'Insert emoji' }));
    dialog = await page.findByRole('dialog', { name: 'Insert emoji' });
    const search = await within(dialog).findByRole('searchbox', { name: 'Search emoji' });
    await userEvent.type(search, 'red heart');
    const heart = await within(dialog).findByRole('gridcell', { name: /^red heart$/ });
    if (heart.getAttribute('aria-selected') !== 'true') await userEvent.keyboard('{ArrowDown}');
    await expect(heart).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(documentText(snapshot)).toBe('I ❤️ this ❤️.'));
    expect(checkDocument(snapshot)).toBe(true);

    await userEvent.click(insert);
    dialog = await page.findByRole('dialog', { name: 'Insert emoji' });
    await userEvent.type(await within(dialog).findByRole('searchbox', { name: 'Search emoji' }), 'no-result-78284');
    await within(dialog).findByText('No matching emoji');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(editor).toHaveFocus());
    expect(documentText(snapshot)).toBe('I ❤️ this ❤️.');
  },
};

export const EmptySearch: Story = {
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Insert emoji' }));
    const dialog = await within(document.body).findByRole('dialog', { name: 'Insert emoji' });
    await userEvent.type(await within(dialog).findByRole('searchbox', { name: 'Search emoji' }), 'no-result-78284');
    await expect(await within(dialog).findByText('No matching emoji')).toBeVisible();
    expect(within(dialog).queryByRole('grid', { name: 'Search emoji' })).toBeNull();
  },
};

export const PopulatedSearch: Story = {
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Insert emoji' }));
    const dialog = await within(document.body).findByRole('dialog', { name: 'Insert emoji' });
    await within(dialog).findByRole('gridcell', { name: /^grinning face$/ });
    expect(within(dialog).getByRole('grid', { name: 'Search emoji' })).toBeVisible();
  },
};

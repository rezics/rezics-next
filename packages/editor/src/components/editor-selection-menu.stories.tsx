import { checkDocument, fromPlainText, type DocumentProfile, type DocumentSnapshot } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { waitForFocus } from '../../../ui/src/test/focus.ts';
import { RichTextEditor } from './rich-text-editor.tsx';
import { editorBrowserInput } from '../test/browser-input.ts';

function demo(profile: DocumentProfile = 'blocks', translated = false) {
  const initial = fromPlainText('Selected words', profile);
  const latest = { current: initial };
  function Demo() {
    const [value, setValue] = useState(initial);
    return (
      <RichTextEditor
        value={value}
        label="Post"
        compact
        labels={translated ? { bold: 'Strong', formatting: 'Selection tools' } : {}}
        onChange={(next) => {
          latest.current = next;
          setValue(next);
        }}
      />
    );
  }
  return { Demo, latest };
}
async function select(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const textbox = canvas.getByRole('textbox', { name: 'Post' });
  await userEvent.click(textbox);
  const range = document.createRange();
  range.selectNodeContents(canvas.getByRole('textbox', { name: 'Post' }));
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
  return canvas;
}
function checked(snapshot: DocumentSnapshot) {
  expect(checkDocument(snapshot)).toBe(true);
  return snapshot.doc.content?.[0];
}
const meta = {
  title: 'Editor/Writing/Selection Menu',
  component: RichTextEditor,
  args: { value: fromPlainText('Selected words'), label: 'Post', onChange: () => undefined },
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-2xl bg-background p-16 text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RichTextEditor>;
export default meta;
type Story = StoryObj<typeof meta>;
const marks = demo();
const blocks = demo();
const profiles = demo('text');
const keyboard = demo('text', true);

export const MarkCommands: Story = {
  render: () => <marks.Demo />,
  async play({ canvasElement }) {
    const canvas = await select(canvasElement);
    const toolbar = within(await canvas.findByRole('toolbar', { name: 'Format text' }));
    for (const [name, mark] of [
      ['Bold', 'bold'],
      ['Italic', 'italic'],
    ]) {
      const button = toolbar.getByRole('button', { name });
      await userEvent.click(button);
      await waitFor(() => {
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(checked(marks.latest.current)?.content?.[0]?.marks?.some((value) => value.type === mark)).toBe(true);
      });
    }
    for (const [name, mark] of [
      ['Strikethrough', 'strike'],
      ['Inline code', 'code'],
      ['Superscript', 'superscript'],
      ['Subscript', 'subscript'],
    ]) {
      await userEvent.click(toolbar.getByRole('button', { name: 'More formatting' }));
      const item = await screen.findByRole('menuitemcheckbox', { name });
      await expect(item).toHaveAttribute('aria-checked', 'false');
      await userEvent.click(item);
      await waitFor(() =>
        expect(checked(marks.latest.current)?.content?.[0]?.marks?.some((value) => value.type === mark)).toBe(true),
      );
    }
    expect(checked(marks.latest.current)?.content?.[0]?.marks?.some((mark) => mark.type === 'superscript')).toBe(false);
    expect(canvas.getByRole('textbox', { name: 'Post' }).querySelector('sub')).toHaveTextContent('Selected words');
    await userEvent.click(toolbar.getByRole('button', { name: 'More formatting' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Clear formatting' }));
    await waitFor(() => expect(checked(marks.latest.current)?.content?.[0]?.marks ?? []).toEqual([]));
    expect(checked(marks.latest.current)?.content?.[0]?.text).toBe('Selected words');
  },
};

export const BlockCommands: Story = {
  render: () => <blocks.Demo />,
  async play({ canvasElement }) {
    const canvas = await select(canvasElement);
    const id = blocks.latest.current.doc.content?.[0]?.attrs?.id;
    for (const [name, type] of [
      ['Heading 2', 'heading'],
      ['Paragraph', 'paragraph'],
      ['Bullet list', 'bulletList'],
      ['Paragraph', 'paragraph'],
      ['Numbered list', 'orderedList'],
      ['Paragraph', 'paragraph'],
      ['Checklist', 'taskList'],
      ['Paragraph', 'paragraph'],
      ['Quote', 'blockquote'],
      ['Paragraph', 'paragraph'],
      ['Code block', 'codeBlock'],
    ]) {
      await userEvent.click(await canvas.findByRole('button', { name: 'Turn into' }));
      // The menu is a shadcn dropdown, which renders in a portal on the page rather than inside the story canvas.
      const menu = within(await screen.findByRole('listbox', { name: 'Turn into' }));
      expect(
        menu.getAllByRole('option').filter((option) => option.getAttribute('data-checked') === 'true'),
      ).toHaveLength(1);
      await userEvent.click(menu.getByRole('option', { name }));
      // The next round must not find this menu while it leaves.
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      await waitFor(() => expect(checked(blocks.latest.current)?.type).toBe(type));
      if (type === 'heading' || type === 'paragraph' || type === 'codeBlock')
        expect(checked(blocks.latest.current)?.attrs?.id).toBe(id);
    }
    expect(checked(blocks.latest.current)?.content?.[0]?.text).toBe('Selected words');
  },
};

export const ProfileCommands: Story = {
  render: () => <profiles.Demo />,
  async play({ canvasElement }) {
    const canvas = await select(canvasElement);
    expect(await canvas.findByRole('toolbar', { name: 'Format text' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Turn into' }));
    const menu = within(await screen.findByRole('listbox', { name: 'Turn into' }));
    expect(menu.queryByRole('option', { name: /table|image/i })).toBeNull();
    expect(canvas.queryByRole('button', { name: /table|image/i })).toBeNull();
    await userEvent.click(menu.getByRole('option', { name: 'Heading 1' }));
    // The settled story must not hold a leaving menu, whose focus guards fail the accessibility check.
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await waitFor(() => expect(checked(profiles.latest.current)?.type).toBe('heading'));
    expect(profiles.latest.current.profile).toBe('text');
  },
};

export const KeyboardReach: Story = {
  render: () => <keyboard.Demo />,
  async play({ canvasElement }) {
    const { events } = await editorBrowserInput();
    const canvas = within(canvasElement);
    const textbox = canvas.getByRole('textbox', { name: 'Post' });
    expect(canvas.queryByRole('toolbar', { name: 'Selection tools' })).toBeNull();
    await select(canvasElement);
    const toolbar = within(await canvas.findByRole('toolbar', { name: 'Selection tools' }));
    await events.keyboard('{Alt>}{F10}{/Alt}');
    const bold = toolbar.getByRole('button', { name: 'Strong' });
    expect(bold).toHaveFocus();
    expect(toolbar.getAllByRole('button').filter((button) => button.tabIndex === 0)).toEqual([bold]);
    await events.keyboard('{ArrowRight}');
    expect(toolbar.getByRole('button', { name: 'Italic' })).toHaveFocus();
    await events.keyboard('{ArrowLeft}{Enter}');
    await waitFor(() => expect(checked(keyboard.latest.current)?.content?.[0]?.marks?.[0]?.type).toBe('bold'));
    // Applying a mark returns focus to the editor on a later frame; a shortcut sent before then is lost.
    await waitForFocus(textbox);
    await events.keyboard('{Alt>}{F10}{/Alt}{End}{Enter}');
    const menu = within(await screen.findByRole('listbox', { name: 'Turn into' }));
    const query = screen.getByRole('combobox', { name: 'Find a block' });
    await waitFor(() => expect(query).toHaveFocus());
    const choices = menu.getAllByRole('option').filter((option) => option.getAttribute('aria-disabled') !== 'true');
    const heading = menu.getByRole('option', { name: 'Heading 1' });
    await events.keyboard('{Home}');
    for (let step = 0; step < choices.indexOf(heading); step++) await events.keyboard('{ArrowDown}');
    await waitFor(() => expect(query).toHaveAttribute('aria-activedescendant', heading.id));
    expect(heading).toHaveAttribute('aria-selected', 'true');
    await events.keyboard('{Escape}');
    await waitForFocus(toolbar.getByRole('button', { name: 'Turn into' }));
    await events.keyboard('{Escape}');
    await waitFor(() => expect(textbox).toHaveFocus());
    expect(window.getSelection()?.toString()).toBe('Selected words');
    window.getSelection()?.collapseToEnd();
    document.dispatchEvent(new Event('selectionchange'));
    await waitFor(() => expect(canvas.queryByRole('toolbar', { name: 'Selection tools' })).toBeNull());
    expect(checkDocument(keyboard.latest.current)).toBe(true);
  },
};

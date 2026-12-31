import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { waitForFocus } from '../../../../ui/src/test/focus.ts';
import { editorBrowserInput, moveToEditorEnd } from '../../test/browser-input.ts';

import { EditorStoryHost, editorSampleChapter } from './editor-story-host';

const meta = {
  title: 'Editor/Writing/Editor Interactions',
  id: 'editor-writing-editor-product',
  component: EditorStoryHost,
  args: { initialDocument: editorSampleChapter, label: 'Chapter draft' },
  tags: ['!dev', 'interaction'],
  // Scripted selectors and command searches use English. Presets follow the toolbar.
  globals: { locale: 'en' },
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Scripted checks for shared editor commands, save callbacks, keyboard navigation and preferences using the same host as Presets.',
      },
    },
  },
} satisfies Meta<typeof EditorStoryHost>;
export default meta;
type Story = StoryObj<typeof meta>;

const editorFor = (textbox: HTMLElement) => (textbox as HTMLElement & { editor: Editor }).editor;
const shortcutSave = fn<(snapshot: DocumentSnapshot) => void>();

export const SaveShortcut: Story = {
  args: { onShortcutSave: shortcutSave },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const textbox = await canvas.findByRole('textbox', { name: 'Chapter draft' });
    const editor = editorFor(textbox);
    const keyboard = await moveToEditorEnd(editor, textbox);
    const shortcut = (target: HTMLElement, isComposing = false) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true, isComposing }),
      );

    // Dispatch within the edit's task so the debounce cannot publish first.
    editor.view.dispatch(editor.state.tr.insertText(' Latest edit.'));
    expect(shortcut(textbox, true)).toBe(true);
    expect(shortcutSave).not.toHaveBeenCalled();
    expect(shortcut(textbox)).toBe(false);
    expect(shortcutSave).toHaveBeenCalledTimes(1);
    const snapshot = shortcutSave.mock.lastCall?.[0];
    expect(checkDocument(snapshot)).toBe(true);
    expect(snapshot?.doc.content?.at(-1)?.content?.at(-1)?.text).toBe(
      'The sea is quiet. The sea carries our story. Latest edit.',
    );

    const note = editor.schema.nodes.footnoteReference!.create({ label: 'Missing' });
    editor.view.dispatch(closeHistory(editor.state.tr.replaceSelectionWith(note)));
    expect(shortcut(textbox)).toBe(false);
    await expect(await canvas.findByRole('alert')).toHaveTextContent('This document could not be saved.');
    await expect(canvas.getByRole('button', { name: 'Save draft' })).toBeDisabled();
    expect(shortcutSave).toHaveBeenCalledTimes(1);

    await keyboard.keyboard('{Control>}z{/Control}');
    await keyboard.keyboard('{Control>}s{/Control}');
    expect(shortcutSave).toHaveBeenCalledTimes(2);
    expect(shortcutSave).toHaveBeenLastCalledWith(snapshot);
    const save = canvas.getByRole('button', { name: 'Save draft' });
    await waitFor(() => expect(save).toBeEnabled());
    save.focus();
    expect(shortcut(save)).toBe(true);
    expect(shortcutSave).toHaveBeenCalledTimes(2);
  },
};

export const Writing: Story = {
  name: 'Find, replace and save',
  args: { preset: 'writing' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const textbox = await canvas.findByRole('textbox', { name: 'Chapter draft' });
    await userEvent.click(canvas.getByRole('button', { name: 'Find and replace' }));
    const find = canvas.getByRole('region', { name: 'Find and replace' });
    const search = within(find).getByRole('textbox', { name: 'Find text' });
    await userEvent.type(search, 'sea');
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('status', { name: 'Saved drafts' })).toHaveTextContent('0');
    await userEvent.click(within(find).getByRole('button', { name: 'Replace with' }));
    await userEvent.type(within(find).getByRole('textbox', { name: 'Replace with' }), 'ocean');
    await userEvent.click(within(find).getByRole('button', { name: 'Replace all' }));
    await waitFor(() => expect(textbox).toHaveTextContent('The ocean is quiet. The ocean carries our story.'));
    await userEvent.click(within(find).getByRole('button', { name: 'Close find and replace' }));
    await waitForFocus(textbox);
    await userEvent.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(textbox).toHaveTextContent('The sea is quiet. The sea carries our story.'));
    await userEvent.click(canvas.getByRole('button', { name: 'Outline and statistics' }));
    await expect(canvas.getByRole('navigation', { name: 'Outline and statistics' })).toHaveTextContent('A voyage');
    await userEvent.click(canvas.getByRole('button', { name: 'Commands' }));
    const dialog = await screen.findByRole('dialog', { name: 'Commands' });
    await userEvent.type(within(dialog).getByRole('combobox', { name: 'Search available commands' }), 'quote');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Commands' })).not.toBeInTheDocument());
    await waitForFocus(textbox);
    await expect(canvas.getByRole('status', { name: 'Saved drafts' })).toHaveTextContent('0');
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Save draft' })).toBeEnabled());
    await userEvent.click(canvas.getByRole('button', { name: 'Save draft' }));
    await expect(canvas.getByRole('status', { name: 'Saved drafts' })).toHaveTextContent('1');
  },
};

export const QuickReplyLink: Story = {
  name: 'Link a selection without expanding the reply',
  args: { preset: 'compact', label: 'Reply' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const textbox = await canvas.findByRole('textbox', { name: 'Reply' });
    const editor = editorFor(textbox);
    const keyboard = await moveToEditorEnd(editor, textbox);
    editor.commands.setTextSelection({ from: 3, to: 9 });
    const before = editor.state.doc;
    const selection = editor.state.selection;
    await keyboard.keyboard('{Control>}k{/Control}');
    const address = await canvas.findByRole('textbox', { name: 'URL' });
    await waitForFocus(address);
    await keyboard.keyboard('https://example.org/log{Enter}');
    await waitForFocus(textbox);
    expect(textbox.querySelector('a')).toHaveTextContent('voyage');
    expect(editor.state.selection.eq(selection)).toBe(true);
    expect(canvas.queryByRole('toolbar', { name: 'Formatting toolbar' })).toBeNull();
    expect(canvas.getByLabelText('Saved drafts')).toHaveTextContent('0');
    await keyboard.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(editor.state.doc.eq(before)).toBe(true));
  },
};

export const Settings: Story = {
  name: 'Preferences preserve undo',
  args: { preset: 'writing' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const textbox = await canvas.findByRole('textbox', { name: 'Chapter draft' });
    const instance = editorFor(textbox);
    const keyboard = await moveToEditorEnd(instance, textbox);
    await keyboard.keyboard(' A new sentence.');
    await waitFor(() => expect(textbox).toHaveTextContent('A new sentence.'));
    await userEvent.click(canvas.getByRole('button', { name: 'Editor settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editor settings' });
    const size = within(dialog).getByRole('spinbutton', { name: 'Text size (px)' });
    await userEvent.clear(size);
    await userEvent.type(size, '20');
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Toolbar' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Hidden' }));
    await expect(canvas.getByLabelText('Saved drafts')).toHaveTextContent('0');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editor settings' })).not.toBeInTheDocument());
    await waitForFocus(textbox);
    expect(editorFor(textbox)).toBe(instance);
    await waitFor(() => expect(window.getComputedStyle(textbox).fontSize).toBe('20px'));
    await expect(canvas.queryByRole('toolbar', { name: 'Formatting toolbar' })).not.toBeInTheDocument();
    await keyboard.keyboard('{Alt>}{F10}{/Alt}');
    await waitForFocus(canvas.getByRole('button', { name: 'Commands' }));
    await keyboard.keyboard('{Escape}');
    await waitForFocus(textbox);
    await keyboard.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(textbox).not.toHaveTextContent('A new sentence.'));
    expect(editorFor(textbox)).toBe(instance);

    // Reopening moves the retained form to a new dialog. Its menu must remain above that dialog.
    await userEvent.click(canvas.getByRole('button', { name: 'Editor settings' }));
    const reopened = within(await screen.findByRole('dialog', { name: 'Editor settings' }));
    await userEvent.click(reopened.getByRole('combobox', { name: 'Toolbar' }));
    await userEvent.click(await reopened.findByRole('option', { name: 'Automatic' }));
    await userEvent.keyboard('{Escape}');
    await waitForFocus(textbox);
    await expect(canvas.getByRole('toolbar', { name: 'Formatting toolbar' })).toBeVisible();
    expect(editorFor(textbox)).toBe(instance);
  },
};

export const Knowledge: Story = {
  name: 'Annotations and command selection',
  args: { preset: 'knowledge' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByRole('textbox', { name: 'Chapter draft' });
    await userEvent.click(canvas.getByRole('button', { name: 'More tools' }));
    await expect(canvas.getByRole('group', { name: 'Annotations' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /^Block actions\b/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Commands' }));
    const dialog = await screen.findByRole('dialog', { name: 'Commands' });
    const query = within(dialog).getByRole('combobox', { name: 'Search available commands' });
    await userEvent.type(query, 'table');
    await expect(within(dialog).getByRole('option', { name: 'Table' })).toBeVisible();
    const validTarget = () => {
      for (const owner of dialog.querySelectorAll<HTMLElement>('[cmdk-input], [cmdk-list]')) {
        const id = owner.getAttribute('aria-activedescendant');
        if (!id) continue;
        const target = dialog.ownerDocument.getElementById(id);
        expect(target).not.toBeNull();
        expect(dialog.contains(target)).toBe(true);
        expect(target).toHaveAttribute('aria-selected', 'true');
        expect(target).toBeVisible();
      }
    };
    await waitFor(validTarget);
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => {
      expect(query.getAttribute('aria-activedescendant')).toBeTruthy();
      validTarget();
    });
    await userEvent.clear(query);
    await userEvent.type(query, 'unmatched-command-query');
    await waitFor(() => expect(query).not.toHaveAttribute('aria-activedescendant'));
    await userEvent.clear(query);
    await userEvent.type(query, 'table');
    await waitFor(validTarget);
  },
};

export const Compact: Story = {
  name: 'Find shortcut in compact writing',
  args: { preset: 'compact' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const textbox = await canvas.findByRole('textbox', { name: 'Chapter draft' });
    await expect(canvas.queryByRole('button', { name: 'Find and replace' })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Commands' })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Format text' })).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(textbox);
    await userEvent.keyboard('{Control>}f{/Control}');
    await expect(canvas.getByRole('region', { name: 'Find and replace' })).toBeVisible();
  },
};

export const CommandPaletteKeyboard: Story = {
  name: 'Command palette keyboard navigation',
  args: { preset: 'writing' },
  async play({ canvasElement }) {
    const { events } = await editorBrowserInput();
    const canvas = within(canvasElement);
    const textbox = await canvas.findByRole('textbox', { name: 'Chapter draft' });
    const commands = canvas.getByRole('button', { name: 'Commands' });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await events.click(commands);
    const dialog = await screen.findByRole('dialog', { name: 'Commands' });
    const search = within(dialog).getByRole('combobox', { name: 'Search available commands' });
    await events.click(search);
    await waitForFocus(search);
    await events.type(search, 'bold');
    await expect(within(dialog).getByRole('option', { name: /Bold/ })).toBeVisible();
    await waitFor(() => {
      const bounds = dialog.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
    });
    await events.keyboard('{Escape}');
    await waitForFocus(textbox);

    await events.click(commands);
    const reopened = await screen.findByRole('dialog', { name: 'Commands' });
    const query = within(reopened).getByRole('combobox', { name: 'Search available commands' });
    await events.type(query, 'link');
    await events.click(within(reopened).getByRole('option', { name: /^Link/ }));
    await waitForFocus(await canvas.findByRole('textbox', { name: 'URL' }));
    await events.keyboard('{Escape}');
    await waitForFocus(textbox);
  },
};

export const ReadOnly: Story = {
  name: 'Read-only command availability',
  args: { readOnly: true },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const textbox = await canvas.findByRole('textbox', { name: 'Chapter draft' });
    await expect(textbox).toHaveAttribute('aria-readonly', 'true');
    await expect(canvas.queryByRole('button', { name: 'Editor settings' })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Outline and statistics' })).toBeVisible();
  },
};

export const KeyboardBindings: Story = {
  args: { preset: 'writing', initialPreferences: { keyboardBindings: { bold: 'Mod-Shift-9', italic: '' } } },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const textbox = await canvas.findByRole('textbox', { name: 'Chapter draft' });
    const editor = editorFor(textbox);
    const keyboard = await moveToEditorEnd(editor, textbox);
    await keyboard.keyboard('{Control>}b{/Control}');
    expect(editor.isActive('bold')).toBe(false);
    await keyboard.keyboard('{Control>}i{/Control}');
    expect(editor.isActive('italic')).toBe(false);
    await keyboard.keyboard('{Control>}{Shift>}9{/Shift}{/Control}');
    expect(editor.isActive('bold')).toBe(true);
    await keyboard.keyboard(' Bound text.');
    await waitFor(() => {
      let bound = false;
      editor.state.doc.descendants((node) => {
        if (node.text?.includes('Bound text.') && node.marks.some((mark) => mark.type.name === 'bold')) bound = true;
      });
      expect(bound).toBe(true);
    });
    await keyboard.keyboard('{Control>}{Shift>}8{/Shift}{/Control}');
    expect(editor.isActive('bulletList')).toBe(true);
  },
};

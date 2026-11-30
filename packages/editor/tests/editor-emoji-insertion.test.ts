import { expect, test } from 'bun:test';
import { Editor, Extension } from '@tiptap/core';
import { history, undo, undoDepth } from '@tiptap/pm/history';
import { AllSelection, TextSelection } from '@tiptap/pm/state';
import { documentExtensionsForProfile } from '../src/components/document-extensions.ts';
import { captureEmojiInsertion, insertPickedEmoji } from '../src/components/editor-emoji-insertion.ts';
import { editorDOM } from './helpers/editor-dom.ts';

const History = Extension.create({ name: 'emojiInsertHistory', addProseMirrorPlugins: () => [history()] });
const mention = { accountId: '00000000-0000-4000-8000-000000000000' };
const openEditor = () =>
  new Editor({
    extensions: [History, ...documentExtensionsForProfile('blocks')],
    injectCSS: false,
    editorProps: { handleScrollToSelection: () => true },
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'first' },
          content: [
            { type: 'text', text: 'Read', marks: [{ type: 'bold' }] },
            { type: 'mention', attrs: mention },
          ],
        },
        { type: 'paragraph', attrs: { id: 'second' }, content: [{ type: 'text', text: 'Next' }] },
      ],
    },
  });

test('an emoji creates one native undo step without replacing markup, objects, or block IDs', () =>
  editorDOM(() => {
    const editor = openEditor();
    try {
      editor.commands.setTextSelection({ from: 1, to: 5 });
      const before = editor.state.doc;
      const target = captureEmojiInsertion(editor)!;
      expect(insertPickedEmoji(editor, target, '👩🏽‍🚀', () => true)).toBe(true);
      const first = editor.state.doc.firstChild!;
      expect(first.attrs.id).toBe('first');
      expect(first.firstChild?.text).toBe('👩🏽‍🚀');
      expect(first.firstChild?.marks[0]?.type.name).toBe('bold');
      expect(first.lastChild?.attrs.accountId).toBe(mention.accountId);
      expect(undoDepth(editor.state)).toBe(1);
      editor.view.dispatch(editor.state.tr.insertText('!'));
      expect(undoDepth(editor.state)).toBe(2);
      undo(editor.state, (transaction) => editor.view.dispatch(transaction));
      undo(editor.state, (transaction) => editor.view.dispatch(transaction));
      expect(editor.state.doc.eq(before)).toBe(true);
    } finally {
      editor.destroy();
    }
  }));

test('a changed visit, caret or payload never applies an old picker selection', () =>
  editorDOM(() => {
    const editor = openEditor();
    try {
      const before = editor.state.doc;
      editor.view.dispatch(editor.state.tr.setSelection(new AllSelection(before)));
      expect(captureEmojiInsertion(editor)).toBeNull();
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(before, 3, 6)));
      expect(captureEmojiInsertion(editor)).toBeNull();
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(before, 3, 8)));
      expect(captureEmojiInsertion(editor)).toBeNull();

      editor.commands.setTextSelection(2);
      const target = captureEmojiInsertion(editor)!;
      expect(insertPickedEmoji(editor, target, '❤️', () => false)).toBe(false);
      editor.commands.setTextSelection(3);
      expect(insertPickedEmoji(editor, target, '❤️', () => true)).toBe(false);
      editor.commands.setTextSelection(2);
      editor.view.dispatch(editor.state.tr.insertText('a', 1, 1));
      editor.commands.setTextSelection(2);
      expect(insertPickedEmoji(editor, target, '❤️', () => true)).toBe(false);

      const latest = captureEmojiInsertion(editor)!;
      editor.setEditable(false);
      expect(insertPickedEmoji(editor, latest, '❤️', () => true)).toBe(false);
      expect(editor.state.doc.textContent).not.toContain('❤️');
    } finally {
      editor.destroy();
    }
  }));

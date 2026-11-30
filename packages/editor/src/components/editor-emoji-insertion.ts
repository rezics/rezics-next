import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node } from '@tiptap/pm/model';
import { TextSelection, type EditorState } from '@tiptap/pm/state';

export type EmojiInsertTarget = { doc: Node; selection: TextSelection };

function inlineSelection(state: EditorState): TextSelection | null {
  const { selection } = state;
  if (
    !(selection instanceof TextSelection) ||
    !selection.$from.parent.isTextblock ||
    !selection.$from.sameParent(selection.$to)
  )
    return null;
  return selection;
}

/** Availability is constant-time even when a host keeps a long selection. */
export function hasEmojiInsertionPoint(editor: Editor): boolean {
  return !editor.isDestroyed && editor.isEditable && !editor.view.composing && !!inlineSelection(editor.state);
}

/** A modal never reuses coordinates from a changed document or replaces an inline object. */
export function captureEmojiInsertion(editor: Editor): EmojiInsertTarget | null {
  if (!hasEmojiInsertionPoint(editor)) return null;
  const { doc } = editor.state;
  const selection = inlineSelection(editor.state)!;
  let textOnly = true;
  doc.slice(selection.from, selection.to).content.forEach((node) => {
    if (!node.isText) textOnly = false;
  });
  return textOnly ? { doc, selection } : null;
}

export function insertPickedEmoji(
  editor: Editor,
  target: EmojiInsertTarget,
  emoji: string,
  isCurrent: () => boolean,
  onRejected?: () => void,
): boolean {
  if (!isCurrent() || !hasEmojiInsertionPoint(editor)) return false;
  const state = editor.state;
  if (state.doc !== target.doc || !state.selection.eq(target.selection)) return false;
  const transaction = state.tr.insertText(emoji, target.selection.from, target.selection.to);
  if (!transaction.docChanged) return false;
  editor.view.dispatch(closeHistory(transaction).scrollIntoView());
  if (state.doc === editor.state.doc) {
    if (isCurrent()) onRejected?.();
    return false;
  }
  // Keep later typing out of this explicit insertion's native undo step.
  if (isCurrent()) editor.view.dispatch(closeHistory(editor.state.tr));
  return true;
}

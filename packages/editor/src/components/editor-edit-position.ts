import type { Editor } from '@tiptap/core';
import type { Node, ResolvedPos } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import type { EditorFindMatch } from './editor-find.tsx';
import { Mapping } from '@tiptap/pm/transform';

export type EditorEditPosition = Readonly<{ blockId: string; offset: number }>;
export type EditorEditPositionRestorer = (position: EditorEditPosition | EditorFindMatch) => boolean;

/** Follow the mounted caret only when the text block at it was actually edited. */
export function editedBlockPosition(
  state: EditorState,
  transaction: Transaction,
  appendedTransactions: readonly Transaction[] = [],
): EditorEditPosition | null {
  const changes = [transaction, ...appendedTransactions];
  if (!changes.some((change) => change.docChanged)) return null;
  const mapping = new Mapping();
  for (const change of changes) mapping.appendMapping(change.mapping);
  const before = mapping.invert();
  const at = (position: ResolvedPos): EditorEditPosition | null => {
    const { parent, parentOffset } = position;
    const blockId = parent.attrs.id;
    if (!parent.isTextblock || typeof blockId !== 'string' || !blockId) return null;
    const previous = transaction.before.nodeAt(before.map(position.before()));
    return previous?.eq(parent) ? null : { blockId, offset: parentOffset };
  };
  const caret = at(state.selection.$head);
  if (caret) return caret;
  // An editor command can change text away from the active selection.
  const end = transaction.before.content.findDiffEnd(state.doc.content)?.b;
  return end === undefined ? null : at(state.doc.resolve(end));
}

/** Resolve a stable text block in the current revision, shortening the offset if it shrank. */
export function resolveEditPosition(document: Node, { blockId, offset }: EditorEditPosition): number | null {
  if (!blockId || !Number.isSafeInteger(offset) || offset < 0) return null;
  const matches: { node: Node; at: number }[] = [];
  document.descendants((node, at) => {
    if (node.attrs.id === blockId) matches.push({ node, at });
  });
  const target = matches[0];
  if (matches.length !== 1 || !target?.node.isTextblock) return null;
  let inside = Math.min(offset, target.node.content.size);
  if (inside > 0 && inside < target.node.content.size) {
    const around = target.node.textBetween(inside - 1, inside + 1, '', ' ');
    if ((around.codePointAt(0) ?? 0) > 0xffff) inside += 1;
  }
  return target.at + 1 + inside;
}

export function revealEditPosition(editor: Editor, position: EditorEditPosition | EditorFindMatch): boolean {
  if (editor.isDestroyed || !editor.isEditable || editor.view.composing || !editor.view.dom.isConnected) return false;
  const { doc } = editor.state;
  const from = 'from' in position ? position.from : resolveEditPosition(doc, position);
  if (from === null) return false;
  const to = 'to' in position ? position.to : from;
  if ('text' in position) {
    // A saved passage must still be one exact run, never a shortened or nearby caret.
    if (
      !Number.isSafeInteger(from) ||
      !Number.isSafeInteger(to) ||
      from < 0 ||
      to > doc.content.size ||
      to <= from ||
      to - from !== position.text.length
    )
      return false;
    const first = doc.resolve(from);
    if (
      !first.parent.inlineContent ||
      !first.sameParent(doc.resolve(to)) ||
      doc.textBetween(from, to) !== position.text
    )
      return false;
  }
  // ProseMirror only scrolls an active DOM selection. A result can be opened
  // from outside the editor, and focusing it may itself dispatch a transaction.
  editor.view.focus();
  if (editor.isDestroyed || !editor.isEditable || editor.view.composing || editor.state.doc !== doc) return false;
  editor.view.dispatch(
    editor.state.tr
      .setSelection(TextSelection.create(doc, from, to))
      .setMeta('addToHistory', false)
      .scrollIntoView(),
  );
  return true;
}

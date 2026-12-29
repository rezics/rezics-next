import type { Editor } from '@tiptap/core';
import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node } from '@tiptap/pm/model';
import { TextSelection, type Selection, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { ReactNode } from 'react';
import type { DocumentVideoOccurrence } from './document-media.tsx';
import type {
  DocumentExtensionContext,
  DocumentExtensionInput,
  DocumentExtensionOccurrence,
} from './document-extension.ts';
import { currentMediaPosition, type MediaEditTarget } from './editor-media-commands.ts';
import { editorSnapshot } from './rich-text-editor-snapshot.ts';
import { slashPluginKey } from './editor-slash-menu.tsx';

export type EditorExtensionControls = Readonly<{
  editable: boolean;
  /** Read root placement anchors only on demand, while this occurrence still owns its position. */
  snapshot: () => DocumentSnapshot | null;
  /** Move a root block in the same undo step. A null anchor means before the first block. */
  update: (payload: unknown, fallback: string, afterBlockId?: string | null) => boolean;
  /** Copy one root component as an independent block immediately after this occurrence. */
  duplicate: (payload: unknown, fallback: string) => string | null;
  remove: () => boolean;
}>;

export type EditorExtensionRenderer = (
  occurrence: DocumentExtensionOccurrence,
  controls: EditorExtensionControls,
) => ReactNode;

export type EditorVideoRenderer = (
  occurrence: DocumentVideoOccurrence,
  controls: {
    editable: boolean;
    update: (change: Omit<DocumentVideoOccurrence, 'id'>) => boolean;
    remove: () => boolean;
  },
) => ReactNode;

export function videoControls(target: MediaEditTarget, isCurrent: () => boolean): Parameters<EditorVideoRenderer>[1] {
  const { editor, node } = target;
  return {
    editable: editor.isEditable,
    update({ reference, caption, conceal }) {
      const pos = currentMediaPosition(target, isCurrent);
      if (pos === null || node.type.name !== 'video') return false;
      return apply(
        editor,
        editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, reference, caption, conceal }),
      );
    },
    remove: extensionControls(target, isCurrent).remove,
  };
}

export type EditorExtensionTools = Readonly<{
  insert: (input: DocumentExtensionInput) => boolean;
  insertText: (value: string) => boolean;
  /** Read the admitted live document, including edits still pending a controlled echo. */
  snapshot: () => DocumentSnapshot | null;
  /** Return a one-use insertion at the reviewed selection. A moved or replaced document declines the edit. */
  prepareInsertion: (options?: { rootCaret?: boolean }) => ((document: DocumentSnapshot) => boolean) | null;
  /** Plain prose selected for conversion. A caret or a typed request starts empty. */
  selectedProse: () => string | null;
  /** Collect an exact working copy for an approved, undoable revision, including pending edits. */
  prepareRevision: () => { body: DocumentSnapshot; apply: (next: DocumentSnapshot) => boolean } | null;
  /** A pending typed shortcut. Cancelling it leaves the author's text in place. */
  request: number | null;
  shortcut: string | null;
  dismiss: () => void;
  context: DocumentExtensionContext;
}>;

export type ExtensionRequest = {
  id: number;
  doc: Node;
  selection: Selection;
  from: number;
  to: number;
};

/** Host shortcuts are literal tokens, never regular expressions or arbitrary input rules. */
export function extensionShortcut(
  view: EditorView,
  from: number,
  to: number,
  text: string,
  defaultInsert: () => Transaction,
  shortcuts: readonly string[],
  open: (range: Omit<ExtensionRequest, 'id'>) => void,
): boolean {
  if (!view.editable || view.composing || from !== to || !text || !view.state.schema.nodes.extensionInline)
    return false;
  const { $from, empty } = view.state.selection;
  if (!empty || $from.pos !== from || !$from.parent.isTextblock || $from.parent.type.name === 'codeBlock') return false;
  if ((view.state.storedMarks ?? $from.marks()).some((mark) => ['code', 'link'].includes(mark.type.name))) return false;
  const token = shortcuts.find((shortcut) => {
    if (!shortcut || !shortcut.endsWith(text)) return false;
    const prefix = shortcut.length - text.length;
    const start = $from.parentOffset - prefix;
    if (start < 0) return false;
    const before = $from.parent.textBetween(Math.max(0, start - 1), $from.parentOffset, '', '\ufffc');
    if (start > 0 && (before[0] === '\\' || (shortcut.startsWith('/') && !/^\s/.test(before)))) return false;
    return before.slice(start > 0 ? 1 : 0) === shortcut.slice(0, prefix);
  });
  if (!token) return false;
  // Apply the native text input first. A declined or dismissed request must keep the complete literal.
  view.dispatch(defaultInsert().setMeta(slashPluginKey, { exit: true }));
  const { doc, selection } = view.state;
  const end = from + text.length;
  const start = end - token.length;
  if (selection.empty && selection.from === end && doc.textBetween(start, end, '', '\ufffc') === token)
    open({ doc, selection, from: start, to: end });
  return true;
}

export function currentExtensionRequest(editor: Editor, request: ExtensionRequest): boolean {
  return editor.state.doc === request.doc && editor.state.selection.eq(request.selection);
}

function apply(editor: Editor, transaction: Transaction): boolean {
  if (!transaction.docChanged) return false;
  try {
    editorSnapshot(transaction.doc, 'blocks');
  } catch {
    return false;
  }
  const before = editor.state.doc;
  editor.view.dispatch(closeHistory(transaction));
  return editor.state.doc !== before;
}

/** Keep a text caret after the block, including a previously unfocused, empty reply. */
function insertBlocks(transaction: Transaction, blocks: Fragment): boolean {
  const { $from } = transaction.selection;
  if (!$from.parent.isTextblock) return false;
  const parent = $from.node(-1);
  const index = $from.index(-1);
  if (!$from.parentOffset && parent.canReplace(index, index, blocks)) {
    transaction.insert($from.before(), blocks);
    transaction.setSelection(TextSelection.create(transaction.doc, $from.pos + blocks.size));
    return true;
  }
  const paragraph = $from.parent.type.schema.nodes.paragraph!;
  if ($from.parentOffset < $from.parent.content.size) {
    const attrs = { ...$from.parent.attrs, id: crypto.randomUUID() };
    transaction.split($from.pos, 1, [{ type: $from.parent.type, attrs }]);
    const gap = transaction.doc.resolve($from.pos + 1);
    if (!gap.parent.canReplace(gap.index(), gap.index(), blocks)) return false;
    transaction.insert($from.pos + 1, blocks);
    transaction.setSelection(TextSelection.create(transaction.doc, $from.pos + 2 + blocks.size));
    return true;
  }
  const tail = paragraph.create({
    id: crypto.randomUUID(),
    lang: $from.parent.attrs.lang,
    dir: $from.parent.attrs.dir,
  });
  const content = blocks.append(Fragment.from(tail));
  if (!parent.canReplace(index + 1, index + 1, content)) return false;
  transaction.insert($from.after(), content);
  transaction.setSelection(TextSelection.create(transaction.doc, $from.after() + blocks.size + 1));
  return true;
}

export function insertExtension(
  editor: Editor,
  input: DocumentExtensionInput,
  isCurrent: () => boolean,
  request?: ExtensionRequest | null,
): boolean {
  if (!isCurrent() || editor.isDestroyed || !editor.isEditable || editor.view.composing) return false;
  if (request && !currentExtensionRequest(editor, request)) return false;
  const { selection, schema, tr } = editor.state;
  const { inline, definition, version, payload, fallback } = input;
  const type = schema.nodes[inline ? 'extensionInline' : 'extensionBlock'];
  if (!type || !(selection instanceof TextSelection) || !selection.$from.sameParent(selection.$to)) return false;
  if (selection.$from.parent.type.name === 'codeBlock') return false;
  try {
    const node = type.create({ id: crypto.randomUUID(), definition, version, payload, fallback });
    if (request) tr.delete(request.from, request.to);
    if (inline) {
      if (!tr.selection.$from.parent.type.contentMatch.matchType(type)) return false;
      const { $from, $to } = tr.selection;
      const marks = tr.storedMarks ?? $from.marksAcross($to) ?? $from.marks();
      tr.replaceSelectionWith(node.mark(marks.filter((mark) => !['code', 'link'].includes(mark.type.name))), false);
    } else {
      if (!tr.selection.empty) tr.deleteSelection();
      if (!insertBlocks(tr, Fragment.from(node))) return false;
    }
  } catch {
    return false;
  }
  return apply(editor, tr.scrollIntoView());
}

function canEdit(editor: Editor, isCurrent: () => boolean) {
  return isCurrent() && !editor.isDestroyed && editor.isEditable && !editor.view.composing;
}

export function extensionSnapshot(editor: Editor, isCurrent: () => boolean): DocumentSnapshot | null {
  if (!canEdit(editor, isCurrent)) return null;
  try {
    return editorSnapshot(editor.state.doc, 'blocks');
  } catch {
    return null;
  }
}

export function insertExtensionText(editor: Editor, text: string, isCurrent: () => boolean): boolean {
  if (!text || !canEdit(editor, isCurrent)) return false;
  const { selection, tr } = editor.state;
  if (!(selection instanceof TextSelection) || !selection.$from.sameParent(selection.$to)) return false;
  if (selection.$from.parent.type.name === 'codeBlock') return false;
  return apply(editor, tr.insertText(text).scrollIntoView());
}

export function prepareBlockInsertion(
  editor: Editor,
  isCurrent: () => boolean,
  request?: ExtensionRequest | null,
  options?: { rootCaret?: boolean },
) {
  if (!canEdit(editor, isCurrent)) return null;
  if (request && !currentExtensionRequest(editor, request)) return null;
  const { selection, doc, schema } = editor.state;
  if (!(selection instanceof TextSelection) || selection.$from.parent.type.name === 'codeBlock') return null;
  if (options?.rootCaret && (!selection.empty || selection.$from.depth !== 1)) return null;
  // A text selection must remain in one container. Never delete through a cell or list boundary.
  if (selection.$from.node(-1) !== selection.$to.node(-1)) return null;
  let used = false;
  return (body: DocumentSnapshot) => {
    if (used || !canEdit(editor, isCurrent) || editor.state.doc !== doc || !selection.eq(editor.state.selection))
      return false;
    if (body.profile !== 'blocks' || !checkDocument(body)) return false;
    const { tr } = editor.state;
    try {
      const blocks = Fragment.fromArray(body.doc.content!.map((item) => schema.nodeFromJSON(item)));
      if (request) tr.delete(request.from, request.to);
      else if (!selection.empty) tr.deleteSelection();
      if (!insertBlocks(tr, blocks)) return false;
    } catch {
      return false;
    }
    used = true;
    return apply(editor, tr.scrollIntoView());
  };
}

export function selectedProse(editor: Editor, current: () => boolean): string | null {
  if (!canEdit(editor, current)) return null;
  const { selection, doc } = editor.state;
  if (!(selection instanceof TextSelection) || selection.$from.depth !== 1 || selection.$to.depth !== 1) return null;
  if (selection.empty) return selection.$from.parent.type.name === 'codeBlock' ? null : '';
  let plain = true;
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.type.name !== 'paragraph' && !(node.isText && !node.marks.length)) plain = false;
  });
  return plain ? doc.textBetween(selection.from, selection.to, '\n\n') : null;
}

export function prepareRevision(editor: Editor, current: () => boolean) {
  const body = extensionSnapshot(editor, current);
  if (!body) return null;
  const { doc, schema } = editor.state;
  return {
    body,
    apply(next: DocumentSnapshot) {
      if (!canEdit(editor, current) || editor.state.doc !== doc || next.profile !== 'blocks' || !checkDocument(next))
        return false;
      try {
        const originals = new Map<string, Node>();
        doc.forEach((node) => originals.set(node.attrs.id, node));
        const blocks = Fragment.fromArray(
          next.doc.content!.map((item) => {
            const parsed = schema.nodeFromJSON(item);
            const original = originals.get(parsed.attrs.id);
            return original?.eq(parsed) ? original : parsed;
          }),
        );
        if (!doc.canReplace(0, doc.childCount, blocks)) return false;
        if (doc.content.eq(blocks)) return true;
        return apply(editor, editor.state.tr.replaceWith(0, doc.content.size, blocks));
      } catch {
        return false;
      }
    },
  };
}

export function extensionControls(target: MediaEditTarget, isCurrent: () => boolean): EditorExtensionControls {
  const { editor, node } = target;
  const editable = editor.isEditable;
  const position = () => (editable ? currentMediaPosition(target, isCurrent) : null);
  return {
    editable,
    snapshot: () => (position() === null ? null : extensionSnapshot(editor, isCurrent)),
    update(payload, fallback, afterBlockId) {
      const pos = position();
      if (pos === null) return false;
      const attrs = { ...node.attrs, payload, fallback };
      const { tr, doc } = editor.state;
      const replacement = node.type.create(attrs, node.content, node.marks);
      // ProseMirror can keep a matching node view when moving an unchanged block.
      // Keep its exact node too, so its guarded controls still own the new position.
      const unchanged = node.eq(replacement);
      if (afterBlockId === undefined) return unchanged || apply(editor, tr.setNodeMarkup(pos, undefined, attrs));
      if (node.isInline || doc.resolve(pos).depth !== 0 || node.attrs.id === afterBlockId) return false;
      let destination = afterBlockId === null ? 0 : -1;
      if (afterBlockId !== null)
        doc.forEach((block, offset) => {
          if (block.attrs.id === afterBlockId) destination = offset + block.nodeSize;
        });
      if (destination < 0) return false;
      tr.delete(pos, pos + node.nodeSize);
      tr.insert(tr.mapping.map(destination), unchanged ? node : replacement);
      return apply(editor, tr.scrollIntoView());
    },
    duplicate(payload, fallback) {
      const pos = position();
      if (pos === null || node.isInline || editor.state.doc.resolve(pos).depth !== 0) return null;
      const id = crypto.randomUUID();
      const copy = node.type.create({ ...node.attrs, id, payload, fallback }, node.content, node.marks);
      return apply(editor, editor.state.tr.insert(pos + node.nodeSize, copy)) ? id : null;
    },
    remove() {
      const pos = position();
      if (pos === null) return false;
      return apply(editor, editor.state.tr.delete(pos, pos + node.nodeSize));
    },
  };
}

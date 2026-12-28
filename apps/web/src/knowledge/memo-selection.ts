import { documentText, fromPlainText, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import type { MemoDetail, MemoReceipt } from './memo';

const textNodes = new Set([
  'doc',
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'codeBlock',
  'hardBreak',
  'text',
]);

const searchNodes = new Set([...textNodes, 'taskList', 'taskItem']);

/** documentText alone can omit annotations, substitute mentions and reveal concealed text. */
function readable(node: DocumentNode, allowed: ReadonlySet<string>): boolean {
  return (
    allowed.has(node.type) &&
    node.attrs?.conceal !== true &&
    !node.marks?.some((mark) => mark.type === 'spoiler') &&
    (node.content ?? []).every((child) => readable(child, allowed))
  );
}

/** Review the entire saved body. A timeline excerpt is never a source. */
export function savedMemoText(selected: MemoReceipt, detail: MemoDetail) {
  return savedText(selected, detail, textNodes);
}

/** Inspection can resolve task state in the original document. Plain text transfers cannot preserve it. */
export function searchableMemoText(selected: MemoReceipt, detail: MemoDetail) {
  return savedText(selected, detail, searchNodes);
}

function savedText(selected: MemoReceipt, detail: MemoDetail, allowed: ReadonlySet<string>) {
  if (
    detail.memoId !== selected.memoId ||
    detail.versionId !== selected.versionId ||
    detail.revisionId !== selected.revisionId
  )
    return { state: 'stale' } as const;
  if (detail.body.profile !== 'text' || !readable(detail.body.doc, allowed)) return { state: 'unsupported' } as const;
  const text = documentText(detail.body);
  // Textarea selection offsets must address the same string, including every line break.
  if (!text.trim() || text.includes('\r') || text.includes('\0') || /[\uD800-\uDFFF]/u.test(text))
    return { state: 'unsupported' } as const;
  return { state: 'ready', text } as const;
}

const maxBytes = 2 * 1024 * 1024;

/** The current note and the selected passage must fit together before dispatching an editor transaction. */
export function fitsMemoAppend(note: DocumentSnapshot, passage: DocumentSnapshot) {
  const content = [...(note.doc.content ?? []), ...(passage.doc.content ?? [])];
  const combined = { ...note, doc: { ...note.doc, content } };
  return new TextEncoder().encode(JSON.stringify(combined)).byteLength <= maxBytes;
}

/** Fresh blocks only. Bound the expansion of newlines in code before allocating paragraph IDs. */
export function selectedMemoBody(selection: string): DocumentSnapshot | null {
  if (!selection.trim() || /[\uD800-\uDFFF]/u.test(selection)) return null;
  let lines = 1;
  for (const character of selection) {
    // Every new paragraph alone needs at least its 36-byte UUID.
    if (character === '\n' && ++lines * 36 > maxBytes) return null;
  }
  const body = fromPlainText(selection, 'blocks');
  // The normalized plain-text snapshot has the same byte length in any key order.
  if (new TextEncoder().encode(JSON.stringify(body)).byteLength > maxBytes || documentText(body) !== selection)
    return null;
  return body;
}

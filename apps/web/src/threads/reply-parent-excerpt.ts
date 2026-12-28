import type { DocumentNode, DocumentSnapshot } from '@rezics/document';

const textContainers = new Set([
  'doc',
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'taskList',
  'taskItem',
  'codeBlock',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
  'ruby',
]);

/** A bounded plain-text projection, never a second document renderer. React escapes the result. */
export function replyParentExcerpt(document: DocumentSnapshot): string {
  let text = '';
  let remaining = 512;
  function visit(node: DocumentNode, depth: number) {
    if (--remaining < 0 || text.length >= 241) return;
    // Omitted branches break visible runs without reading their text, alt, fallback or destination.
    if (
      depth > 32 ||
      node.attrs?.conceal ||
      node.marks?.some((mark) => mark.type === 'spoiler') ||
      (node.type !== 'text' && node.type !== 'hardBreak' && !textContainers.has(node.type))
    ) {
      if (text && !/\s$/u.test(text)) text += ' ';
      return;
    }
    if (node.type === 'text') text += (node.text ?? '').slice(0, 241 - text.length);
    else if (node.type === 'hardBreak') text += ' ';
    else {
      for (const child of node.content ?? []) {
        visit(child, depth + 1);
        if (remaining <= 0 || text.length >= 241) break;
      }
      if (node.type !== 'ruby') text += ' ';
    }
  }
  visit(document.doc, 0);
  text = text.replace(/\s+/gu, ' ').trim();
  // The probe or the final cut can split a supplementary character.
  const excerpt = text.slice(0, 240).replace(/[\uD800-\uDBFF]$/u, '').trimEnd();
  return text.length > 240 ? `${excerpt}…` : excerpt;
}

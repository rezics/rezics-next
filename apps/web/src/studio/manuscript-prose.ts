import { identifiableNodeNames, type DocumentNode } from '@rezics/document';

const prose = new Set([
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
  'horizontalRule',
  'hardBreak',
  'ruby',
  'text',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
]);

export function proseNode(node: DocumentNode) {
  return prose.has(node.type);
}

export function portableProse(node: DocumentNode) {
  return proseNode(node) && !node.marks?.some((mark) => mark.type === 'link');
}

/** Block identities and reference targets belong to the source, even for a copy from this document. */
export function freshBlock(node: DocumentNode): DocumentNode {
  if (!portableProse(node)) throw new TypeError('reference');
  return {
    ...node,
    ...(identifiableNodeNames.has(node.type) ? { attrs: { ...node.attrs, id: crypto.randomUUID() } } : {}),
    ...(node.content ? { content: node.content.map(freshBlock) } : {}),
  };
}

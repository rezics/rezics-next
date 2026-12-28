import type { DocumentNode } from '@rezics/document';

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

export function portableProse(node: DocumentNode) {
  return prose.has(node.type) && !node.marks?.some((mark) => mark.type === 'link');
}

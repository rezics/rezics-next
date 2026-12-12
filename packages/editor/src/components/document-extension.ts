import type { Node, ResolvedPos } from '@tiptap/pm/model';
import type { ReactNode } from 'react';

export type DocumentExtensionContext = 'text' | 'standalone' | 'table';

export type DocumentExtensionInput = Readonly<{
  inline: boolean;
  definition: string;
  version: string;
  payload: unknown;
  fallback: string;
}>;

export type DocumentExtensionOccurrence = DocumentExtensionInput &
  Readonly<{
    id: string;
    context: DocumentExtensionContext;
  }>;

/** Declining a definition or version keeps the authored fallback. */
export type DocumentExtensionRenderer = (occurrence: DocumentExtensionOccurrence) => ReactNode;

export function documentExtensionOccurrence(
  node: Node,
  context: DocumentExtensionContext,
): DocumentExtensionOccurrence {
  const { id, definition, version, payload, fallback } = node.attrs;
  return { id, inline: node.isInline, definition, version, payload, fallback, context };
}

/** Text adjacent to an inline atom changes its automatic presentation without changing the authored payload. */
export function extensionContext(position: ResolvedPos, occupied: number): DocumentExtensionContext {
  for (let depth = position.depth; depth > 0; depth--) if (position.node(depth).type.name === 'table') return 'table';
  return position.parent.isTextblock &&
    (position.parent.type.name !== 'paragraph' || position.parent.content.size !== occupied)
    ? 'text'
    : 'standalone';
}

/** Static rendering supplies the immediate parent only. Track table ancestry in a single pass. */
export function readingExtensionContexts(root: Node) {
  const contexts = new WeakMap<Node, DocumentExtensionContext>();
  const visit = (parent: Node, table: boolean) => {
    parent.forEach((node) => {
      if (node.type.name === 'extensionInline' || node.type.name === 'extensionBlock') {
        const standalone = !node.isInline || (parent.type.name === 'paragraph' && parent.childCount === 1);
        contexts.set(node, table ? 'table' : standalone ? 'standalone' : 'text');
      } else if (!node.isLeaf) visit(node, table || node.type.name === 'table');
    });
  };
  visit(root, false);
  return contexts;
}

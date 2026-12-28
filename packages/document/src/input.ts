// SPDX-License-Identifier: Apache-2.0
import {
  documentVersion,
  identifiableNodeNames,
  normalizeDocument,
  type DocumentNode,
  type DocumentProfile,
  type DocumentSnapshot,
} from './snapshot.ts';

/** Editor/import helper. Existing unique IDs survive; duplicate or absent IDs become new units. */
export function withDocumentIds(doc: DocumentNode, generateId: () => string = () => crypto.randomUUID()): DocumentNode {
  const used = new Set<string>();
  const visit = (node: DocumentNode): DocumentNode => {
    let attrs = node.attrs;
    if (identifiableNodeNames.has(node.type)) {
      let id = attrs?.id;
      if (typeof id !== 'string' || !id || used.has(id)) {
        id = generateId();
        if (!id || used.has(id)) throw new TypeError('Document ID generator must return a new nonempty ID');
      }
      used.add(id);
      attrs = { ...attrs, id };
    }
    return {
      ...node,
      ...(attrs ? { attrs } : {}),
      ...(node.content ? { content: node.content.map(visit) } : {}),
    };
  };
  return visit(doc);
}

/** Each line becomes a paragraph; a trailing newline remains a final empty paragraph. */
export function fromPlainText(
  text: string,
  profile: DocumentProfile = 'text',
  generateId?: () => string,
): DocumentSnapshot {
  const content: DocumentNode[] = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => ({
      type: 'paragraph',
      ...(line ? { content: [{ type: 'text', text: line }] } : {}),
    }));
  return normalizeDocument({
    version: documentVersion,
    profile,
    doc: withDocumentIds({ type: 'doc', content }, generateId),
  });
}

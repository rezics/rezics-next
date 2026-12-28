import { documentParagraphs, schemaForProfile, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { findSnapshotPassages, type EditorPassage } from '@rezics/editor';

// Only Reference reads across ruby bases. Keep every other node so blocks, breaks and
// objects still separate phrases. Offsets in this view must never select editable text.
export function referenceSearchBody(body: DocumentSnapshot): DocumentSnapshot {
  function unwrap(node: DocumentNode): DocumentNode {
    if (!node.content) return node;
    const content = node.content.flatMap((child) => (child.type === 'ruby' ? (child.content ?? []) : unwrap(child)));
    return { ...node, content };
  }
  return { ...body, doc: unwrap(body.doc) };
}

// Rebuild the same range on the fresh read. Paragraph separators and expanded inline
// objects in the displayed text can change a match ordinal.
export function referencePassage(body: DocumentSnapshot, query: string, passage: EditorPassage) {
  const { from, to, text } = passage;
  const search = referenceSearchBody(body);
  const hit = findSnapshotPassages(search, query, from, 1).passages[0];
  if (!hit || hit.from !== from || hit.to !== to || hit.text !== text) return null;

  const doc = schemaForProfile(search.profile).nodeFromJSON(search.doc);
  const start = doc.resolve(from);
  let depth = start.depth;
  while (depth && !start.node(depth).isTextblock) depth--;
  if (!depth) return null;
  const block = start.node(depth);
  const paragraphs = documentParagraphs(body);
  let offset = 0;
  for (const paragraph of paragraphs) {
    if (paragraph.id !== block.attrs.id) {
      offset += paragraph.text.length + 1;
      continue;
    }
    // Keep the projection local to this leaf and verify it against the document owner's text.
    const prefix = (end: number) =>
      block.textBetween(0, end, '', (node) => {
        switch (node.type.name) {
          case 'hardBreak':
            return '\n';
          case 'mention':
            return '@';
          case 'footnoteReference':
            return '[^' + node.attrs.label + ']';
          case 'extensionInline':
            return String(node.attrs.fallback ?? '');
          default:
            return '';
        }
      });
    if (prefix(block.content.size) !== paragraph.text) return null;
    offset += prefix(from - start.start(depth)).length;
    const projection = paragraphs.map((unit) => unit.text).join('\n');
    if (projection.slice(offset, offset + text.length) !== text) return null;
    return { text: projection, passage: { query, offset } };
  }
  return null;
}

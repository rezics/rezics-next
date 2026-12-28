import { documentParagraphs, schemaForProfile, type DocumentSnapshot } from '@rezics/document';
import { findSnapshotPassages, type EditorPassage } from '@rezics/editor';

// Match in editor coordinates first. The reader adds paragraph separators, omits ruby
// annotations and expands some inline objects. A match ordinal in that text can differ.
export function referencePassage(body: DocumentSnapshot, query: string, passage: EditorPassage) {
  const { from, to, text } = passage;
  const hit = findSnapshotPassages(body, query, from, 1).passages[0];
  if (!hit || hit.from !== from || hit.to !== to || hit.text !== text) return null;

  const doc = schemaForProfile(body.profile).nodeFromJSON(body.doc);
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

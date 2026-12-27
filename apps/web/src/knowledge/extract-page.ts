import {
  hasDocumentContent,
  identifiableNodeNames,
  normalizeDocument,
  schemaForProfile,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import type { ReviewedPassage } from '@rezics/editor';
import type { KnowledgePrivateHead } from './private-knowledge';
import { admitReferenceManifest, referenceLimit, writeReference } from './reference-model';

export type PassageReader = (reviewed: DocumentSnapshot) => ReviewedPassage | null;
type Range = Exclude<ReturnType<PassageReader>, string | null>;
export type PageExcerpt = Range & { title: string; body: DocumentSnapshot; anchor: string };

const prose = new Set([
  'heading',
  'paragraph',
  'hardBreak',
  'text',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'taskItem',
  'taskList',
  'horizontalRule',
  'codeBlock',
]);
const styles = new Set(['bold', 'italic', 'code', 'underline', 'strike', 'superscript', 'subscript', 'language']);

function supported(node: DocumentNode): boolean {
  return (
    prose.has(node.type) &&
    !node.attrs?.conceal &&
    !node.marks?.some((mark) => !styles.has(mark.type)) &&
    (node.content ?? []).every(supported)
  );
}

function reidentify(node: DocumentNode): DocumentNode {
  return {
    ...node,
    ...(identifiableNodeNames.has(node.type) ? { attrs: { ...node.attrs, id: crypto.randomUUID() } } : {}),
    ...(node.content ? { content: node.content.map(reidentify) } : {}),
  };
}

/** Only offsets come from the editable view. Slice the admitted, normalized revision itself. */
export function pageExcerpt(
  body: DocumentSnapshot,
  range: ReturnType<PassageReader>,
): PageExcerpt | 'missing' | 'unsupported' {
  if (!range || typeof range === 'string') return range ?? 'unsupported';
  try {
    const { first, last, selection } = range;
    const original = body.doc.content!.slice(first, last + 1);
    const anchor = original[0]?.attrs?.id;
    if (typeof anchor !== 'string' || original.length !== last - first + 1) return 'unsupported';
    let blocks = original;
    if (selection) {
      if (!original.every((node) => node.type === 'paragraph' || node.type === 'heading')) return 'unsupported';
      const doc = schemaForProfile(body.profile).nodeFromJSON(body.doc);
      const start = doc.resolve(selection.from);
      const end = doc.resolve(selection.to);
      if (start.depth !== 1 || end.depth !== 1 || start.index(0) !== first || end.index(0) !== last)
        return 'unsupported';
      blocks = doc.cut(selection.from, selection.to).toJSON().content;
    }
    if (!blocks.every(supported)) return 'unsupported';
    const snapshot = normalizeDocument({
      version: body.version,
      profile: 'blocks',
      doc: { type: 'doc', content: blocks.map(reidentify) },
    });
    if (!hasDocumentContent(snapshot)) return 'missing';
    const title =
      (blocks[0]?.content ?? [])
        .map((node) => node.text ?? ' ')
        .join('')
        .trim()
        .split('\n')[0] ?? '';
    // Refuse cuts within a surrogate pair rather than saving replacement characters.
    if (
      selection &&
      /[\uD800-\uDFFF]/u.test(blocks.flatMap((node) => node.content?.map((child) => child.text) ?? []).join(''))
    )
      return 'unsupported';
    return { ...range, body: snapshot, anchor, title: title.length <= 512 ? title : '' };
  } catch {
    return 'unsupported';
  }
}

export function withPageReference(head: KnowledgePrivateHead, anchor: string, documentId: string, label: string) {
  const references = head.references ?? [];
  if (
    references.length >= referenceLimit ||
    documentId === head.documentId ||
    references.some((ref) => ref.target?.kind === 'document' && ref.target.documentId === documentId)
  )
    return null;
  const next = writeReference(
    { body: head.body, references },
    { id: crypto.randomUUID(), role: 'about', sourceBlockId: anchor, target: { kind: 'document', documentId } },
    label,
  );
  return admitReferenceManifest(next.body, next.references) ? next : null;
}

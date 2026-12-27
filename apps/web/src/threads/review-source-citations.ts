import { schemaForProfile, type DocumentSnapshot } from '@rezics/document';
import type { EditorEditPosition } from '@rezics/editor';
import { isExactRevisionCitation } from './exact-revision-href';
import { postReferenceLabelLimit, projectPostReading, type PostReferenceEntry } from './post-reference-list';
import { isPublicationScopeId } from './publication-scope';

export type Citation = {
  postId: string;
  revisionId: string;
  label: string;
  href: string;
  ordinal: number;
  uses: { position: EditorEditPosition; excerpt: string }[];
};

function abbreviated(text: string) {
  const characters = Array.from(text.trim().replace(/\s+/gu, ' '));
  return characters.length > postReferenceLabelLimit
    ? characters.slice(0, postReferenceLabelLimit - 1).join('') + '…'
    : characters.join('');
}

export function citationsFor(body: DocumentSnapshot): Citation[] {
  const visible = new Map<number, PostReferenceEntry>();
  projectPostReading(body, undefined, undefined, (link) => {
    if (isExactRevisionCitation(link.href, location.origin)) visible.set(link.position, link);
  });
  if (!visible.size) return [];

  // Match the renderer's mark order, including concealed links. Definitions have independent readers.
  const doc = schemaForProfile(body.profile).nodeFromJSON(body.doc);
  const ranges: { from: number; to: number; link: PostReferenceEntry }[] = [];
  let markIndex = 0;
  doc.descendants((node, from) => {
    if (node.type.name === 'footnoteDefinition') return false;
    for (const mark of node.marks) {
      if (mark.type.name !== 'link') continue;
      const link = visible.get(markIndex++);
      if (!link || !node.isText || mark.attrs.href !== link.href) continue;
      // Emphasis may split one visible link into several consecutive text runs.
      const last = ranges.at(-1);
      const to = from + node.nodeSize;
      if (last?.to === from && mark.isInSet(doc.resolve(from).nodeBefore?.marks ?? [])) last.to = to;
      else ranges.push({ from, to, link });
    }
  });

  const distinct = new Map<string, Citation>();
  for (const { from, to, link } of ranges) {
    const { href, ordinal } = link;
    const [, , , postId, , revisionId] = new URL(href).pathname.split('/');
    if (!isPublicationScopeId(postId) || !isPublicationScopeId(revisionId)) continue;
    const at = doc.resolve(from);
    let depth = at.depth;
    while (depth > 0 && !at.node(depth).isTextblock) depth--;
    const blockId = at.node(depth).attrs.id;
    if (typeof blockId !== 'string') continue;
    const position = { blockId, offset: from - at.start(depth) };
    const key = postId + '/' + revisionId;
    const text = doc.textBetween(from, to);
    const citation: Citation = distinct.get(key) ?? {
      postId,
      revisionId,
      label: abbreviated(text),
      href,
      ordinal,
      uses: [],
    };
    // A short piece of adjacent plain draft text distinguishes identical labels. Never cross
    // another mark, inline object or block, or include this context in a read or download.
    const next = doc.resolve(to).nodeAfter;
    const excerpt = abbreviated(text + (next?.isText && !next.marks.length ? next.text : ''));
    citation.uses.push({ position, excerpt });
    distinct.set(key, citation);
  }
  return Array.from(distinct.values());
}

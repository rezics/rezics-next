import { normalizeDocument, serializeDocument } from '@rezics/document';
import { withPageReference, type PageExcerpt } from './extract-page';
import type { KnowledgeDocumentReceipt, KnowledgePrivateHead } from './private-knowledge';
import { admitReferenceManifest, type ReferenceDraft } from './reference-model';

export type SectionCopy = {
  excerpt: PageExcerpt;
  receipt: KnowledgeDocumentReceipt;
  title: string;
};

export type SectionChange = SectionCopy & { next: ReferenceDraft };

// The receipt identifies an independent document. Its original revision and exact
// copied bytes must still be current, even if its title has never changed.
export function matchesSectionCopy(
  head: KnowledgePrivateHead,
  source: KnowledgePrivateHead,
  child: KnowledgePrivateHead | undefined,
  { receipt, title, excerpt }: SectionCopy,
) {
  return !!(
    head.sha256 && head.placement &&
    source.documentId === head.documentId &&
    source.revisionId === head.revisionId &&
    source.sha256 === head.sha256 &&
    source.placement?.placementId === head.placement.placementId &&
    source.placement.structureRevisionId === receipt.structureRevisionId &&
    source.placement.notebookTitle === head.placement.notebookTitle &&
    source.placement.notebookSubjectId === head.placement.notebookSubjectId &&
    source.title === head.title &&
    source.language === head.language &&
    source.licence === head.licence &&
    JSON.stringify(source.subjectIds) === JSON.stringify(head.subjectIds) &&
    JSON.stringify(source.references ?? []) === JSON.stringify(head.references ?? []) &&
    serializeDocument(source.body) === serializeDocument(head.body) &&
    child?.sha256 &&
    child.documentId === receipt.documentId &&
    child.notebookId === receipt.notebookId &&
    child.revisionId === receipt.revisionId &&
    child.placement?.placementId === receipt.placementId &&
    child.placement.structureRevisionId === receipt.structureRevisionId &&
    child.title === title &&
    child.language === head.language &&
    child.licence === head.licence &&
    !child.references?.length &&
    serializeDocument(child.body) === serializeDocument(excerpt.body)
  );
}

// Work on the exact admitted parent. Only the copied child has regenerated IDs.
export function sectionChange(head: KnowledgePrivateHead, copy: SectionCopy): SectionChange | 'anchored' | null {
  const { excerpt, receipt, title } = copy;
  const { first, last, anchor } = excerpt;
  const blocks = head.body.doc.content;
  const heading = blocks?.[first];
  if (
    excerpt.selection || !blocks || head.body.profile !== 'blocks' || last <= first ||
    heading?.type !== 'heading' || heading.attrs?.id !== anchor ||
    !admitReferenceManifest(head.body, head.references ?? [])
  ) return null;
  let end = first + 1;
  while (end < blocks.length) {
    const block = blocks[end]!;
    if (block.type === 'heading' && Number(block.attrs?.level) <= Number(heading.attrs.level)) break;
    end++;
  }
  if (end !== last + 1 || excerpt.body.doc.content?.length !== end - first) return null;

  const content = [...blocks.slice(0, first + 1), ...blocks.slice(end)];
  const reduced = normalizeDocument({ ...head.body, doc: { ...head.body.doc, content } });
  // Check all remaining components and sourceBlockIds, including IDs nested in removed lists.
  if (!admitReferenceManifest(reduced, head.references ?? [])) return 'anchored';
  const linked = withPageReference({ ...head, body: reduced }, anchor, receipt.documentId, title);
  if (!linked) return null;
  const component = linked.body.doc.content!.at(-1)!;
  content.splice(first + 1, 0, component);
  const body = normalizeDocument({ ...head.body, doc: { ...head.body.doc, content } });
  if (new TextEncoder().encode(serializeDocument(body)).byteLength > 2 * 1024 * 1024) return null;
  return { ...copy, next: { body, references: linked.references } };
}

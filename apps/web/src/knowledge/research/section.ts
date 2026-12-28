import { normalizeDocument, serializeDocument, type DocumentNode } from '@rezics/document';
import type { KnowledgePrivateHead } from '../private-knowledge';
import { admitReferenceManifest, componentReferenceId, referenceLimit, type ReferenceDraft } from '../reference-model';
import { researchDraft, type Finding, type ResearchSelection } from './draft';

type Labels = Record<Finding | 'passage' | 'whole', string>;

// Match a previously inserted section by its words and anchored citations. A title or
// citation alone can legitimately occur in several sections. Generated IDs differ on retry.
function alreadyPresent(head: KnowledgePrivateHead, section: ReferenceDraft) {
  const old = normalizeDocument(head.body).doc.content!;
  const next = section.body.doc.content!;
  const existing = new Map(head.references?.map((reference) => [reference.id, reference] as const));
  const starts = section.references.map((ref) => next.findIndex((block) => block.attrs?.id === ref.sourceBlockId));
  const words = next.slice(0, -starts.length);
  // Each possible end is a managed reference, bounded by the manifest limit.
  return old.some((block, end) => {
    if (end + 1 < next.length || !componentReferenceId(block)) return false;
    const start = end + 1 - next.length;
    if (
      !section.references.every((ref, i) => {
        const id = componentReferenceId(old[start + words.length + i]!);
        const match = id && existing.get(id);
        return (
          match &&
          match.role === ref.role &&
          match.sourceBlockId === old[start + starts[i]!]!.attrs?.id &&
          JSON.stringify(match.target) === JSON.stringify(ref.target)
        );
      })
    )
      return false;
    return words.every((node, i) => {
      const before = old[start + i]!;
      return before.type === node.type && JSON.stringify(before.content) === JSON.stringify(node.content);
    });
  });
}

export function addResearchSection(head: KnowledgePrivateHead, selection: ResearchSelection, labels: Labels) {
  if (head.body.profile !== 'blocks') return 'profile' as const;
  try {
    const review = researchDraft(selection, labels)?.draft;
    if (!review) return 'invalid' as const;
    const heading: DocumentNode = {
      type: 'heading',
      attrs: { id: crypto.randomUUID(), level: 2 },
      content: [{ type: 'text', text: review.title }],
    };
    const section = {
      body: normalizeDocument({
        ...review.body,
        doc: { type: 'doc', content: [heading, ...review.body.doc.content!] },
      }),
      references: review.references,
    };
    if (alreadyPresent(head, section)) return 'duplicate' as const;
    const references = [...(head.references ?? []), ...section.references];
    if (references.length > referenceLimit) return 'limit' as const;
    const body = normalizeDocument({
      ...head.body,
      doc: { ...head.body.doc, content: [...head.body.doc.content!, ...section.body.doc.content!] },
    });
    if (!admitReferenceManifest(body, references)) return 'invalid' as const;
    if (new TextEncoder().encode(serializeDocument(body)).byteLength > 2 * 1024 * 1024) return 'limit' as const;
    return { body, references };
  } catch {
    return 'invalid' as const;
  }
}

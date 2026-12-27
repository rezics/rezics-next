import { checkDocument, fromPlainText } from '@rezics/document';
import {
  knowledgeIdPattern,
  samePassage,
  sha256Pattern,
  sharedSourceLimit,
  type KnowledgePassage,
} from '../public-address.ts';
import type { KnowledgePublicDocument } from '../public-read';
import { parseReferenceTarget, referenceBlock, writeReference, type ReferenceDraft } from '../reference-model.ts';

export type Finding = 'supports' | 'challenges' | 'unclear';
export const researchTextLimits = { claim: 256, comment: 1200, conclusion: 4000 } as const;

type Reading = Pick<
  KnowledgePublicDocument,
  'documentId' | 'revisionId' | 'publicationId' | 'subjectId' | 'sourceSha256' | 'sha256' | 'body'
>;

export type ResearchSelection = {
  claim: string;
  conclusion: string;
  sources: readonly {
    request: KnowledgePassage;
    document?: Reading;
    failure?: 'missing' | 'interrupted';
    finding?: Finding;
    comment: string;
  }[];
};

function validId(value: unknown): value is string {
  return typeof value === 'string' && knowledgeIdPattern.test(value);
}

/** A live selection can confirm a pin only when every public coordinate still agrees. */
export function researchTarget(request: KnowledgePassage, document: Reading) {
  const citation = request.citation;
  if (
    !citation ||
    !validId(citation.publicationId) ||
    document.publicationId !== citation.publicationId ||
    document.documentId !== request.documentId ||
    document.revisionId !== request.revisionId ||
    document.sourceSha256 !== citation.sha256
  )
    return null;
  const target = parseReferenceTarget({
    kind: 'revision',
    documentId: request.documentId,
    revisionId: request.revisionId,
    sha256: citation.sha256,
    blockId: citation.blockId,
  });
  if (target?.kind !== 'revision') return null;
  const { blockId } = target;
  if (blockId && (/[\u0000-\u001f\u007f]/u.test(blockId) || !referenceBlock(document.body, blockId))) return null;
  return target;
}

function validText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && !/[\u0000\uD800-\uDFFF]/u.test(value);
}

/** Prepare one unsaved note from the host's explicitly selected, already admitted public readings. */
export function researchDraft(selection: ResearchSelection, labels: Record<Finding | 'passage' | 'whole', string>) {
  if (!selection) return null;
  const { claim, conclusion, sources } = selection;
  if (!validText(claim, researchTextLimits.claim) || !claim.trim()) return null;
  if (!validText(conclusion, researchTextLimits.conclusion) || !conclusion.trim()) return null;
  if (!Array.isArray(selection.sources) || !sources.length || sources.length > sharedSourceLimit) return null;
  const subjectId = sources[0]?.document?.subjectId;
  if (!validId(subjectId)) return null;

  const seen: KnowledgePassage[] = [];
  const assessments = [];
  for (const row of sources) {
    if (!row?.request || !row.document || row.failure !== undefined) return null;
    const { document, finding, comment } = row;
    if (finding !== 'supports' && finding !== 'challenges' && finding !== 'unclear') return null;
    if (!validText(comment, researchTextLimits.comment) || !validId(document.subjectId)) return null;
    if (typeof document.sha256 !== 'string' || !sha256Pattern.test(document.sha256) || !checkDocument(document.body))
      return null;
    const target = researchTarget(row.request, document);
    if (!target || seen.some((prior) => samePassage(prior, row.request))) return null;
    seen.push(row.request);
    const judgment = labels?.[finding];
    const label = target.blockId ? labels?.passage : labels?.whole;
    if (!validText(judgment, 256) || !judgment.trim() || !validText(label, 256) || !label.trim()) return null;
    assessments.push({ target, label, text: [judgment.trim(), comment.trim()].filter(Boolean).join(' — ') });
  }

  const lines = assessments.map(({ text }) => text);
  const body = fromPlainText([...lines, conclusion.trim()].join('\n\n'), 'blocks');
  let draft: ReferenceDraft = { body, references: [] };
  let start = 0;
  for (const { target, label, text } of assessments) {
    const sourceBlockId = body.doc.content?.[start]?.attrs?.id;
    if (typeof sourceBlockId !== 'string') return null;
    draft = writeReference(draft, { id: crypto.randomUUID(), sourceBlockId, role: 'cites', target }, label);
    // Each newline creates a paragraph. One empty paragraph separates assessments.
    start += text.split(/\r\n?|\n/).length + 1;
  }
  return { subjectId, requireUnshared: true as const, draft: { title: claim.trim(), ...draft } };
}

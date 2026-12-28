import { normalizeDocument, serializeDocument } from '@rezics/document';
import { applyWriting, captureWriting, reviewWriting } from './draft-file';
import type { KnowledgePrivateHead } from './private-knowledge';
import type { KnowledgeHistoryRevision } from './history';

export type ParallelDraft = Parameters<typeof captureWriting>[1];

function sameMetadata(a: ParallelDraft, b: ParallelDraft) {
  return (
    a.language === b.language &&
    a.licence === b.licence &&
    JSON.stringify(a.subjectIds) === JSON.stringify(b.subjectIds) &&
    JSON.stringify(a.references ?? []) === JSON.stringify(b.references ?? [])
  );
}

export function sameReviewedSave(head: KnowledgePrivateHead, other: KnowledgeHistoryRevision | KnowledgePrivateHead) {
  return (
    head.documentId === other.documentId &&
    head.revisionId === other.revisionId &&
    !!head.sha256 &&
    head.sha256 === other.sha256 &&
    head.title === other.title &&
    sameMetadata(head, other) &&
    serializeDocument(head.body) === serializeDocument(other.body)
  );
}

/** Reuse the plain-writing projection in memory. A partial projection must never replace the editor. */
export function parallelWriting(base: KnowledgePrivateHead, draft: ParallelDraft, current: KnowledgePrivateHead) {
  try {
    if (!sameMetadata(base, draft) || base.body.profile !== current.body.profile) return null;
    const original = { ...base, body: normalizeDocument(base.body) };
    const local = { ...draft, body: normalizeDocument(draft.body) };
    const { file } = captureWriting(original, local);
    if (!file || file.edits.some(([, , anchor]) => anchor !== undefined)) return null;

    // Prove that replay on the original reconstructs the entire visible draft, including order and marks.
    const all = new Set(file.edits.map(([id]) => id));
    const replay = applyWriting(file, original, all);
    if (!replay || replay.title !== draft.title || serializeDocument(replay.body) !== serializeDocument(local.body))
      return null;

    const linked = new Set([...(base.references ?? []), ...(current.references ?? [])].map((ref) => ref.sourceBlockId));
    const before = new Map(original.body.doc.content!.map((node) => [node.attrs?.id, node]));
    const rows = reviewWriting(file, original, current).map((row) => ({
      ...row,
      previous: row.id ? (before.get(row.id)?.content?.[0]?.text ?? '') : base.title,
    }));
    if (rows.some((row) => !row.available || linked.has(row.id))) return null;

    return {
      rows,
      combine(selected: Set<string>) {
        const result = applyWriting(file, current, selected);
        if (!result || !result.title.trim()) return null;
        return result;
      },
    };
  } catch {
    return null;
  }
}

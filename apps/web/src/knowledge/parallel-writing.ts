import { normalizeDocument, serializeDocument, type DocumentNode } from '@rezics/document';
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

// Compare the whole normalized block, including its identity, type and attributes.
function finalText(block: DocumentNode, current: DocumentNode | undefined) {
  if (block.type !== 'paragraph' && block.type !== 'heading') return;
  const part = block.content?.[0];
  if (block.content?.length !== 1 || part?.type !== 'text' || part.marks?.length || !part.text?.trim()) return;
  if (JSON.stringify(block) === JSON.stringify(current)) return part.text;
}

/** Reuse the plain-writing projection in memory. A partial projection must never replace the editor. */
export function parallelWriting(base: KnowledgePrivateHead, draft: ParallelDraft, current: KnowledgePrivateHead) {
  try {
    if (!sameMetadata(base, draft) || base.body.profile !== current.body.profile) return null;
    const original = { ...base, body: normalizeDocument(base.body) };
    const local = { ...draft, body: normalizeDocument(draft.body) };
    const { file } = captureWriting(original, local);
    if (!file) return null;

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

    const additions = file.edits.filter(([, , after]) => after !== undefined);
    const first = additions[0];
    if (first) {
      // Exact replay above rules out local moves and omissions. Only one contiguous
      // group may follow the original last block, which must still end the save.
      const tail = original.body.doc.content!.at(-1)!;
      const anchor = first[2];
      if (
        !anchor ||
        anchor !== tail.attrs?.id ||
        linked.has(anchor) ||
        additions.some(([, , after]) => after !== anchor)
      )
        return null;
      const saved = finalText(tail, normalizeDocument(current.body).doc.content!.at(-1));
      if (!saved || all.has(anchor)) return 'unsafe-end' as const;
      const text = additions.map(([, line]) => line).join('\n');
      if (!text.trim()) return null;

      // Show the entire addition once, even across review pages. Verify that it
      // fits and that none of its IDs collide with nested nodes in the newer save.
      if (!applyWriting(file, current, new Set(additions.map(([id]) => id)))) return null;
      const group = rows.splice(rows.length - additions.length)[0]!;
      rows.unshift({ ...group, saved, text });
    }

    return {
      rows,
      combine(selected: Set<string>) {
        const ids = new Set(selected);
        if (first) {
          for (const [id] of additions) {
            if (selected.has(first[0])) ids.add(id);
            else ids.delete(id);
          }
        }
        const result = applyWriting(file, current, ids);
        if (!result || !result.title.trim()) return null;
        return result;
      },
    };
  } catch {
    return null;
  }
}

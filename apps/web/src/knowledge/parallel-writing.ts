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
function unchangedText(block: DocumentNode, current: DocumentNode | undefined) {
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
    const { file, partial } = captureWriting(original, local);
    if (!file || partial) return null;

    // Prove that replay on the original reconstructs the entire visible draft, including order and marks.
    const all = new Set(file.edits.map(([id]) => id));
    const replay = applyWriting(file, original, all);
    if (!replay || replay.title !== draft.title || serializeDocument(replay.body) !== serializeDocument(local.body))
      return null;

    const linked = new Set([...(base.references ?? []), ...(current.references ?? [])].map((ref) => ref.sourceBlockId));
    const blocks = original.body.doc.content!;
    const before = new Map(blocks.map((node) => [node.attrs?.id, node]));
    const changes = reviewWriting(file, original, current).map((row) => ({
      ...row,
      previous: row.id ? (before.get(row.id)?.content?.[0]?.text ?? '') : base.title,
    }));
    const rows = changes.filter((row) => !row.insert);
    const additions = file.edits.filter(([, , after]) => after !== undefined);
    const first = additions[0];
    let following: string | undefined;
    if (first) {
      // Replay proves the local order. Resolve a single gap from the original IDs,
      // then check both edges at the left block's position in the current save.
      const anchor = first[2];
      if (!anchor || linked.has(anchor) || additions.some(([, , after]) => after !== anchor)) return null;
      const index = blocks.findIndex((block) => block.attrs?.id === anchor);
      const left = blocks[index]!;
      const right = blocks[index + 1];
      const group = changes.find((row) => row.insert)!;
      const position = group.position;
      const now = normalizeDocument(current.body).doc.content!;
      const saved = position ? unchangedText(left, now[position - 1]) : undefined;
      if (right) {
        const id = String(right.attrs?.id);
        if (linked.has(id)) return null;
        following = position ? unchangedText(right, now[position]) : undefined;
        if (!saved || !following || all.has(anchor) || all.has(id)) return 'unsafe-gap' as const;
      } else if (!saved || all.has(anchor) || position !== now.length) return 'unsafe-end' as const;
      const text = additions.map(([, line]) => line).join('\n');
      if (!text.trim()) return null;

      // Keep the group together even across pages. Parsing the result checks
      // size, references and collisions with nested IDs in the newer save.
      if (!applyWriting(file, current, new Set(additions.map(([id]) => id)))) return null;
      rows.unshift({ ...group, saved, text });
    }
    if (changes.some((row) => !row.available || linked.has(row.id))) return null;

    return {
      rows,
      following,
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

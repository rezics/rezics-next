import { schemaForProfile } from '@rezics/document';
import { findSnapshotPassages } from '@rezics/editor';
import { sameHostedTarget } from './hosted-contract';
import type { ManuscriptView } from './manuscript-contract';
import { draftGroupSize, type DraftResults } from './manuscript-find';

export function startReview(page: DraftResults): DraftResults {
  return { ...page, previous: [], review: { kept: 0, through: 0, inChapter: 0 } };
}

// The cursor seeks older headers. Updating this already admitted chapter moves
// it earlier. Retain later hits and the first unread header, never rewind the list.
function refill(page: DraftResults, saved: ManuscriptView, start: number): DraftResults {
  const { documentId, revisionId, sha256, title } = saved;
  const item = { ...page.hits[0]!.item, revisionId, sha256, title };
  const later = page.hits.filter((hit) => hit.item.documentId !== documentId);
  let next = page.next;
  if (next?.remaining[0]?.documentId === documentId) {
    const remaining = next.remaining.slice(1);
    next = remaining.length || next.cursor ? { ...next, remaining, start: 0 } : null;
  }
  const found = findSnapshotPassages(saved.body, page.query, start, draftGroupSize - later.length);
  const hits = [...found.passages.map((passage) => ({ item, passage })), ...later];
  const { kept, through, inChapter, restarted } = page.review!;
  const review = found.passages.length
    ? { kept, through, inChapter, ...(found.next !== null && { more: found.next }) }
    : { kept, through: 0, inChapter: 0 };
  return { ...page, hits, next, review: { ...review, ...(restarted && { restarted }) } };
}

/** Rebuild only the edited chapter. Never trust an ordinal after an arbitrary edit. */
export function resumeReview(page: DraftResults, saved: ManuscriptView, original: ManuscriptView | null) {
  const hit = page.hits[0]!;
  if (sameHostedTarget(hit.item, saved)) return page;
  const { through, kept, inChapter } = page.review!;
  let unchanged = false;
  if (original && sameHostedTarget(hit.item, original) && original.body.profile === saved.body.profile) {
    const schema = schemaForProfile(saved.body.profile);
    const before = schema.nodeFromJSON(original.body.doc);
    const after = schema.nodeFromJSON(saved.body.doc);
    const difference = before.content.findDiffStart(after.content);
    unchanged = difference === null || difference >= through;
  }
  if (unchanged) return refill(page, saved, through);
  return refill({ ...page, review: { kept: kept - inChapter, through: 0, inChapter: 0, restarted: true } }, saved, 0);
}

/** The writer explicitly kept this occurrence in a clean draft. */
export function keepAndAdvance(page: DraftResults, saved: ManuscriptView): DraftResults {
  const [current, ...hits] = page.hits;
  const { kept, inChapter, more } = page.review!;
  const review = { kept: kept + 1, through: current!.passage.to, inChapter: inChapter + 1 };
  if (hits[0]?.item.documentId === saved.documentId)
    return { ...page, hits, review: { ...review, ...(more !== undefined && { more }) } };
  const start = more ?? (page.next?.remaining[0]?.documentId === saved.documentId ? page.next.start : undefined);
  if (start !== undefined) return refill({ ...page, review }, saved, start);
  return { ...page, hits, review: { kept: review.kept, through: 0, inChapter: 0 } };
}

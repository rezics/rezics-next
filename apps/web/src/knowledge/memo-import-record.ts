import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import type { MemoReceipt } from './memo';
import type { ImportReview } from './memo-import-preview';
import { isKnowledgeId } from './private-knowledge';

const format = 'rezics-memo-progress-v1';
const maxBytes = 1024 * 1024;
export type RecordedCopy = {
  receipt: MemoReceipt;
  addedLine?: boolean;
  verified?: 'same' | 'markers' | 'changed' | 'unavailable';
};
export type RecordProposal = {
  review: ImportReview;
  recorded: Map<number, RecordedCopy>;
  skipped: Set<number>;
  uncertain: Set<number>;
};

async function digest(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('');
}

// The name can be part of the appended text. Raw bytes preserve file order and duplicate occurrences.
export async function recordSource(file: File, viewer: string) {
  const fingerprint = await digest(await file.arrayBuffer());
  return digest(new TextEncoder().encode(JSON.stringify([format, viewer, file.name, fingerprint])).buffer);
}

export function progressFile(
  source: string,
  review: ImportReview,
  state: {
    recorded: ReadonlyMap<number, RecordedCopy>;
    saved: ReadonlyMap<number, RecordedCopy>;
    skipped: ReadonlySet<number>;
    results: ReadonlyMap<number, string>;
  },
) {
  // Explicit projection. A pending write has no exportable retry, even after a failed replay.
  const rows = review.rows.map(({ number }) => {
    const receipt = (state.saved.get(number) ?? state.recorded.get(number))?.receipt;
    if (receipt) return [receipt.memoId, receipt.versionId, receipt.revisionId];
    const result = state.results.get(number);
    const unknown = result === 'uncertain' || result === 'review';
    // Undoing a skip on another visit must still require a deliberate new-copy decision.
    if (state.skipped.has(number)) return unknown ? 'skip-review' : 'skip';
    return unknown ? 'review' : null;
  });
  const blob = new Blob([JSON.stringify({ format, source, rows })], { type: 'application/json' });
  if (blob.size > maxBytes) throw new Error();
  return blob;
}

export async function readProgress(file: File, source: string, review: ImportReview): Promise<RecordProposal> {
  if (!file.size || file.size > maxBytes) throw new Error();
  const value = parseCatalogueJson(new Uint8Array(await file.arrayBuffer()), maxBytes);
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== 3 ||
    !('format' in value) ||
    value.format !== format ||
    !('source' in value) ||
    value.source !== source ||
    !('rows' in value) ||
    !Array.isArray(value.rows) ||
    value.rows.length !== review.rows.length
  )
    throw new Error();
  const ids = new Set<string>();
  const recorded = new Map<number, RecordedCopy>();
  const skipped = new Set<number>();
  const uncertain = new Set<number>();
  for (const [index, item] of value.rows.entries()) {
    if (item === null) continue;
    const row = review.rows[index]!;
    if (!row.preview) throw new Error();
    if (item === 'skip' || item === 'skip-review') {
      skipped.add(row.number);
      if (item === 'skip-review') uncertain.add(row.number);
    } else if (item === 'review') uncertain.add(row.number);
    else {
      if (!Array.isArray(item) || item.length !== 3) throw new Error();
      const [memoId, versionId, revisionId] = item;
      if (!isKnowledgeId(memoId) || !isKnowledgeId(versionId) || !isKnowledgeId(revisionId) || ids.has(memoId))
        throw new Error();
      ids.add(memoId);
      recorded.set(row.number, { receipt: { memoId, versionId, revisionId } });
    }
  }
  if (!recorded.size && !skipped.size && !uncertain.size) throw new Error();
  return { review, recorded, skipped, uncertain };
}

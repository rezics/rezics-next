import { createHash } from 'node:crypto';
import { sameResource } from '@rezics/operations/resource';
import { routeOf } from '../route/route.ts';
import { COLLECTION_COPY_LIMIT } from './collection-private-copy-input.ts';
import type { PresentedMember } from './member-presentation.ts';

type Pair = { original: string; copy: string; digest: string };
export type CopySelectionRecord = { revision: number; pairs: Pair[] };
export type CopyReview = {
  copiedRevision: number;
  currentRevision: number;
  others: PresentedMember[];
  next: string | null;
  readings: {
    position: number;
    personalNote: string | null;
    current: PresentedMember | null;
    noteChanged: boolean;
    inPlan: boolean;
  }[];
};

// The digest never leaves the service. It answers only whether a still-disclosed note changed.
export function sourceNoteDigest(id: string, note: string | null) {
  return createHash('sha256')
    .update(JSON.stringify([id, note]))
    .digest('hex');
}

export function savedSelection(value: unknown, source: string, destination: string): CopySelectionRecord | null {
  const record = value as CopySelectionRecord | null;
  if (
    !record ||
    !Number.isSafeInteger(record.revision) ||
    record.revision < 1 ||
    !Array.isArray(record.pairs) ||
    !record.pairs.length ||
    record.pairs.length > COLLECTION_COPY_LIMIT
  )
    return null;
  const originals = new Set<string>();
  const copies = new Set<string>();
  for (const pair of record.pairs) {
    if (
      !pair ||
      typeof pair.original !== 'string' ||
      typeof pair.copy !== 'string' ||
      routeOf(pair.original) !== routeOf(source) ||
      routeOf(pair.copy) !== routeOf(destination) ||
      typeof pair.digest !== 'string' ||
      !/^[0-9a-f]{64}$/.test(pair.digest) ||
      originals.has(pair.original) ||
      copies.has(pair.copy)
    )
      return null;
    originals.add(pair.original);
    copies.add(pair.copy);
  }
  return record;
}

export function compareSelection(
  record: CopySelectionRecord,
  currentRevision: number,
  originals: PresentedMember[],
  personal: PresentedMember[],
  next: string | null,
): CopyReview {
  const others = originals.filter((row) => !record.pairs.some((pair) => pair.original === row.id));
  const order = new Map(originals.map((row, i) => [row.id, i]));
  const readings = record.pairs.map(({ original, copy, digest }, index) => {
    const current = originals.find((row) => row.id === original) ?? null;
    const saved = personal.find((row) => row.id === copy);
    const paired = saved?.target && (!current || (current.target && sameResource(saved.target, current.target)));
    return {
      position: index + 1,
      personalNote: paired ? saved.note : null,
      inPlan: !!paired,
      current,
      noteChanged: !!current && sourceNoteDigest(original, current.note) !== digest,
    };
  });
  const rank = (row: (typeof readings)[number]) => (row.current ? order.get(row.current.id)! : originals.length);
  readings.sort((a, b) => rank(a) - rank(b));
  return { copiedRevision: record.revision, currentRevision, readings, others, next };
}

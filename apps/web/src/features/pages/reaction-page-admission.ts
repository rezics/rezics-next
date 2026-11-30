import type { PageRead } from '@rezics/composition';
import { reactionKinds, type ReactionKind } from '@rezics/ui/reaction-kinds';
import { isRecord } from './shared';

const admitted = new Set<string>(reactionKinds);

export type NativeReactionSummaryPage = {
  counts: Partial<Record<ReactionKind, number>>;
};

function hasExactKeys(value: unknown, expected: readonly string[]): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
  );
}

function nativeWatermark(value: unknown): boolean {
  return (
    value === null ||
    (hasExactKeys(value, ['epoch', 'position']) &&
      typeof value.epoch === 'number' &&
      Number.isSafeInteger(value.epoch) &&
      value.epoch >= 1 &&
      typeof value.position === 'string' &&
      /^[1-9][0-9]*$/.test(value.position))
  );
}

/** Public reaction totals from the planned reactions leaf. Viewer slots are not part of this page. */
export function nativeReactionSummaryPage(read: unknown, body: unknown): NativeReactionSummaryPage | undefined {
  if (!isRecord(read) || read.kind !== 'reactions' || !isRecord(body) || !Array.isArray(body.counts)) return;
  if (!nativeWatermark(body.watermark)) return;
  const counts: NativeReactionSummaryPage['counts'] = {};
  const seen = new Set<string>();
  for (const row of body.counts) {
    if (
      !hasExactKeys(row, ['kind', 'count']) ||
      typeof row.kind !== 'string' ||
      !admitted.has(row.kind) ||
      seen.has(row.kind) ||
      typeof row.count !== 'number' ||
      !Number.isSafeInteger(row.count) ||
      row.count < 1
    )
      return;
    seen.add(row.kind);
    counts[row.kind as ReactionKind] = row.count;
  }
  return { counts };
}

export function plannedReactionRead(
  read: PageRead | undefined,
  subject: string | null,
): read is PageRead & {
  kind: 'reactions';
  id: string;
} {
  return (
    !!read &&
    read.kind === 'reactions' &&
    typeof subject === 'string' &&
    read.id.toLowerCase() === subject.toLowerCase()
  );
}

import type { schemaForProfile, DocumentSnapshot } from '@rezics/document';
import type { HostedPublicationActivationProgress } from './index.ts';

export const hostedIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** UUIDv8 occurrence identity with Content's route bytes; stable for an exact command replay. */
export async function hostedOccurrenceId(catalogueId: string, idempotencyKey: string): Promise<string> {
  if (!hostedIdPattern.test(catalogueId)) throw new TypeError('Invalid hosted catalogue ID.');
  const route = catalogueId.slice(24, 28);
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(['studio.hosted-occurrence', catalogueId, idempotencyKey])),
  );
  const bytes = new Uint8Array(digest).slice(0, 16);
  bytes[6] = (bytes[6]! & 15) | 128;
  bytes[8] = (bytes[8]! & 63) | 128;
  bytes[10] = Number.parseInt(route.slice(0, 2), 16);
  bytes[11] = Number.parseInt(route.slice(2), 16);
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Match stable top-level identities. Insertions alone do not move retained blocks.
 * Visit differences in the new order, followed by removals in the old order. */
export function manuscriptBlockChanges(
  before: DocumentSnapshot,
  after: DocumentSnapshot,
  schema: ReturnType<typeof schemaForProfile>,
  visit?: (from: number | null, to: number | null, edited: boolean, reordered: boolean) => void,
) {
  const retained = new Set((after.doc.content ?? []).map((node) => node.attrs!.id));
  let rank = 0;
  const previous = new Map(
    (before.doc.content ?? []).map(
      (node, index) => [node.attrs!.id, { node, index, rank: retained.has(node.attrs!.id) ? rank++ : -1 }] as const,
    ),
  );
  let nextRank = 0;
  let added = 0;
  let edited = 0;
  let reordered = false;
  for (const [index, node] of (after.doc.content ?? []).entries()) {
    const id = node.attrs!.id;
    const old = previous.get(id);
    if (!old) {
      added++;
      visit?.(null, index, false, false);
      continue;
    }
    previous.delete(id);
    const moved = old.rank !== nextRank++;
    const changed = node !== old.node && !schema.nodeFromJSON(node).eq(schema.nodeFromJSON(old.node));
    if (moved) reordered = true;
    if (changed) edited++;
    if (moved || changed) visit?.(old.index, index, changed, moved);
  }
  if (visit) for (const { index } of previous.values()) visit(index, null, false, false);
  return { added, edited, removed: previous.size, reordered };
}

/** Gaps are allowed, but a swap always names consecutive positions on this page. */
export function validManuscriptOrder(
  items: readonly { occurrenceId: string; ordinal: number; canSwapNext: boolean }[],
) {
  if (new Set(items.map((row) => row.occurrenceId)).size !== items.length) return false;
  return items.every((row, index) => {
    if (!row.canSwapNext && !items[index - 1]?.canSwapNext) return false;
    const next = items[index + 1];
    return next ? (row.canSwapNext ? next.ordinal === row.ordinal + 1 : next.ordinal > row.ordinal) : !row.canSwapNext;
  });
}

/** A source stage marked sealed is still not a sealed candidate. */
export function hostedReleaseReadiness(progress: {
  stage: { state: string; candidateCount: string };
  candidate: { coverageComplete: boolean; placementCount: string; sealed: boolean } | null;
  candidateReady: boolean;
}): 'prepared' | 'ready' | 'advance' | 'invalid' {
  const { stage, candidate, candidateReady } = progress;
  if (!candidate) return candidateReady ? 'invalid' : 'advance';
  if (stage.state !== 'sealed' || candidateReady !== candidate.sealed) return 'invalid';
  if (!candidate.coverageComplete) return candidate.sealed ? 'invalid' : 'advance';
  if (candidate.placementCount !== stage.candidateCount) return 'invalid';
  return candidate.sealed ? 'prepared' : 'ready';
}

export function validHostedActivation(value: HostedPublicationActivationProgress) {
  return (
    BigInt(value.checkedTargetCount) <= BigInt(value.totalTargetCount) &&
    value.restartRequired === (value.state === 'restart') &&
    (value.state === 'activated' ? value.publicationId !== null : value.publicationId === null) &&
    (!['ready', 'activated'].includes(value.state) || value.checkedTargetCount === value.totalTargetCount)
  );
}

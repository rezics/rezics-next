import { createHash } from 'node:crypto';
import { ProblemError } from '../http/problem-error.ts';
import { ORDINARY_COLLECTION_PAGE_LIMIT } from './contract/collection-page-limits.ts';
import type { CompleteCollectionPopulation } from './contract/index.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import type { WorkAllowance, WorkReceipt } from './contract/work-dimensions.ts';

type Support = Readonly<{ occurrence: string; original: string; terminal: string }>;
export type Observation = Readonly<{ source: string; supports: readonly Support[] }>;
export type Anchor = Readonly<{ redirect: string | null; allowed: boolean; evidence: readonly unknown[] }>;
export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function unavailable(): never {
  throw new ProblemError('dependency_unavailable');
}

/** Two complete reads, each with a paid pair per placement. Preflight sealed
 * reads with both lookahead reservations. Curated seeks settle actual occurrences before disclosure. */
export function visitorWindow(limit: number | undefined, candidates: number, sealed: boolean) {
  if (
    limit === undefined ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 2 * ORDINARY_COLLECTION_PAGE_LIMIT + 1
  )
    return 0;
  return Math.min(limit, Math.floor((candidates - (sealed ? 2 : 0)) / 4) + 1);
}

export function admitPopulation(
  metadata: Pick<
    NativeCollectionMetadata,
    'curatorAccountId' | 'membershipKind' | 'authority' | 'visibility' | 'outputPublication'
  >,
  current: { lostCurator: boolean; memberCount: number },
  limit: number,
  allowOwnerOverflow = false,
  visitorLimit = 0,
  allowVisitorOrder = false,
) {
  const { membershipKind, authority, visibility, curatorAccountId, outputPublication } = metadata;
  const lost = !curatorAccountId || current.lostCurator;
  const manual = membershipKind === 'curated';
  if (lost && (visibility !== 'public' || (!manual && !outputPublication))) throw new ProblemError('not_found');
  if (!manual && visibility === 'private') throw new ProblemError('unsupported_query');
  if (manual ? authority !== 'curated' : authority !== 'activated_output' || !outputPublication) unavailable();
  // Charge non-Subject occurrences too. Reserve the extra raw key before either seek.
  const count = manual ? current.memberCount : Number(outputPublication?.members);
  if (!Number.isSafeInteger(count) || count < 0) unavailable();
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > ORDINARY_COLLECTION_PAGE_LIMIT)
    throw new ProblemError('unsupported_query');
  if (count + 1 > limit) {
    if (allowOwnerOverflow && manual && !lost) return { manual, count, overflow: true };
    if (
      visibility !== 'private' &&
      Number.isSafeInteger(visitorLimit) &&
      visitorLimit <= 2 * ORDINARY_COLLECTION_PAGE_LIMIT + 1 &&
      count + 1 <= visitorLimit
    )
      return { manual, count, expanded: true as const };
    if (allowVisitorOrder && visibility !== 'private' && (!manual || !lost))
      return { manual, count, visitor: true as const };
    throw new ProblemError('unsupported_query');
  }
  return { manual, count };
}

/** The LEFT JOIN must retain the exact pinned head on empty and every live occurrence on a miss. */
export function curatedSupports(
  rows: readonly { generation: string; occurrence: string | null; original: string | null; terminal: string | null }[],
  generation: string,
  count: number,
): Support[] {
  if (rows.length !== Math.max(1, count)) unavailable();
  const seen = new Set<string>();
  const result: Support[] = [];
  for (const { generation: current, occurrence, original, terminal } of rows) {
    if (current !== generation) throw new ProblemError('stale_cursor');
    if (count === 0 && occurrence === null && original === null && terminal === null) return [];
    if (!count || !occurrence || seen.has(occurrence)) unavailable();
    seen.add(occurrence);
    if (original === null && terminal === null) continue;
    if (!original || !terminal) unavailable();
    result.push({ occurrence, original, terminal });
  }
  return consistentSupports(result);
}

type EndpointPair = Pick<Support, 'original' | 'terminal'>;

/** The sealed key identifies the occurrence. A whole-query output may have a different
 * supporting original. Disclosure uses that restored original and the sealed terminal. */
export function publishedSupports(selected: readonly EndpointPair[], restored: readonly EndpointPair[]) {
  if (selected.length !== restored.length) unavailable();
  const seen = new Set<string>();
  const supports = restored.map(({ original, terminal }, index) => {
    const selectedKey = selected[index]!;
    const occurrence = selectedKey.original;
    if (!occurrence || seen.has(occurrence) || !original || !terminal || selectedKey.terminal !== terminal)
      unavailable();
    seen.add(occurrence);
    return { occurrence, original, terminal };
  });
  return consistentSupports(supports);
}

function consistentSupports(supports: Support[]) {
  const targets = new Map<string, string>();
  for (const { original, terminal } of supports) {
    // Even across disclosure packets a key has one destination. A terminal must resolve to itself.
    if (
      (targets.has(original) && targets.get(original) !== terminal) ||
      (targets.has(terminal) && targets.get(terminal) !== terminal)
    )
      unavailable();
    targets.set(original, terminal);
    targets.set(terminal, terminal);
  }
  return supports;
}

export function readableSupport({ original, terminal }: EndpointPair, anchors: ReadonlyMap<string, Anchor>) {
  const from = anchors.get(original);
  const to = anchors.get(terminal);
  if (!from || !to || from.redirect !== (original === terminal ? null : terminal) || to.redirect !== null)
    unavailable();
  return from.allowed && to.allowed;
}

export function eligiblePopulation(observation: Observation, anchors: ReadonlyMap<string, Anchor>) {
  const eligible = new Set<string>();
  const evidence = observation.supports.map(({ occurrence, original, terminal }) => {
    if (readableSupport({ original, terminal }, anchors)) eligible.add(terminal);
    return [occurrence, original, terminal, anchors.get(original), anchors.get(terminal)];
  });
  return { subjectIds: Object.freeze([...eligible].sort()), digest: digest([observation.source, evidence]) };
}

type DirectObservation = ReturnType<typeof eligiblePopulation> & { work: WorkReceipt };

/** The request owns the shrinking allowance. No prior receipt or cursor can authorize the repeat. */
export async function completeCollection(
  allowance: WorkAllowance,
  observe: (allowance: WorkAllowance) => Promise<DirectObservation>,
  opened?: DirectObservation,
): Promise<CompleteCollectionPopulation> {
  const first = opened ?? (await observe(allowance));
  return Object.freeze({
    ...first,
    async revalidate(remaining: WorkAllowance) {
      const current = await observe(remaining).catch((error: unknown) => {
        if (error instanceof ProblemError && error.code === 'unsupported_query')
          throw Object.assign(new ProblemError('stale_cursor'), { work: 'work' in error ? error.work : undefined });
        throw error;
      });
      if (current.digest !== first.digest)
        throw Object.assign(new ProblemError('stale_cursor'), { work: current.work });
      return current.work;
    },
  });
}

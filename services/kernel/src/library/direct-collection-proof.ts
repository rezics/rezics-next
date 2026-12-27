import { createHash } from 'node:crypto';
import { ProblemError } from '../http/problem-error.ts';
import { ORDINARY_COLLECTION_PAGE_LIMIT, type CompleteCollectionPopulation } from './contract/source.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import type { WorkAllowance, WorkReceipt } from './contract/work-dimensions.ts';

type Support = Readonly<{ occurrence: string; original: string; terminal: string }>;
export type Observation = Readonly<{ source: string; supports: readonly Support[] }>;
export type Anchor = Readonly<{ redirect: string | null; allowed: boolean; evidence: readonly unknown[] }>;
export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function unavailable(): never {
  throw new ProblemError('dependency_unavailable');
}

export function admitPopulation(
  metadata: Pick<
    NativeCollectionMetadata,
    'curatorAccountId' | 'membershipKind' | 'authority' | 'visibility' | 'outputPublication'
  >,
  current: { lostCurator: boolean; memberCount: number },
  limit: number,
  allowOwnerOverflow = false,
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
  return result;
}

export function readableSupport({ original, terminal }: Support, anchors: ReadonlyMap<string, Anchor>) {
  const from = anchors.get(original);
  const to = anchors.get(terminal);
  if (!from || !to || from.redirect !== (original === terminal ? null : terminal) || to.redirect !== null)
    unavailable();
  return from.allowed && to.allowed;
}

export function eligiblePopulation(observation: Observation, anchors: ReadonlyMap<string, Anchor>) {
  const eligible = new Set<string>();
  const evidence = observation.supports.map(({ occurrence, original, terminal }) => {
    if (readableSupport({ original, terminal, occurrence }, anchors)) eligible.add(terminal);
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

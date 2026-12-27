import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import {
  observeIdentityMappingsForRecheck,
  readIdentityMappingWindow,
} from '../semantic/identity-adapters/identity-epoch-read.ts';
import { readIdentityBasis, readIdentityMappings } from '../semantic/identity-adapters/read.ts';
import {
  admitCanonicalKeyset,
  type CanonicalKeysetAdmission,
  type SearchIdentityMapping,
} from './canonical-keyset-admit.ts';

export {
  admitCanonicalKeyset,
  bindExecutedSearchRequest,
  bindSearchIdentityCursorRequest,
  executedRatingPair,
  executedSearchOperands,
  type CanonicalHitKey,
  type CanonicalKeysetAdmission,
  type ExecutedRatingPair,
  type ExecutedSearchOperands,
  type ExecutedSearchRequest,
  type SearchIdentityMapping,
} from './canonical-keyset-admit.ts';

/** Published identity meaning bound into every confidential Search continuation. */
export type SearchIdentityEpoch = Readonly<{ status: 'ready'; digest: string }> | Readonly<{ status: 'preparing' }>;

const MAPPING_PAGE = 100;

/** One digest for the current published identity meaning, or readiness while an epoch is pending. */
export async function observeSearchIdentityEpoch(
  pool: Pool,
  deadline: number,
  freshSearch = false,
): Promise<SearchIdentityEpoch> {
  const observed = await readIdentityBasis(pool, { deadline, freshSearch });
  return observed.state === 'ready' ? { status: 'ready', digest: observed.basis.digest } : { status: 'preparing' };
}

function searchIdentityMapping(
  mapping: Awaited<ReturnType<typeof readIdentityMappings>>[number],
): SearchIdentityMapping {
  if (mapping.state === 'mapped') return { state: 'mapped', original: mapping.original, terminal: mapping.terminal };
  if (mapping.state === 'pending') return { state: 'pending', original: mapping.original };
  if (mapping.state === 'absent') return { state: 'absent' };
  return { state: 'unavailable', reason: mapping.reason };
}

export async function readSearchIdentityMappings(
  pool: Pool,
  originals: readonly string[],
): Promise<readonly SearchIdentityMapping[]> {
  if (!originals.length) return [];
  const mappings: SearchIdentityMapping[] = [];
  for (let offset = 0; offset < originals.length; offset += MAPPING_PAGE)
    mappings.push(
      ...(
        await readIdentityMappings(pool, originals.slice(offset, offset + MAPPING_PAGE), { coLocatedHomes: true })
      ).map(searchIdentityMapping),
    );
  return mappings;
}

/** Resolve maintained identity paths for the disclosed page, then admit unique terminals. */
export async function resolveCanonicalKeyset<T extends { id: string }>(
  pool: Pool,
  subjects: readonly T[],
): Promise<CanonicalKeysetAdmission<T>> {
  if (!subjects.length)
    return {
      status: 'ready',
      accepted: new Map(),
      keys: new Map(),
      canonicalId: (value) => value.id,
    };
  return admitCanonicalKeyset(
    subjects,
    await readSearchIdentityMappings(
      pool,
      subjects.map((subject) => subject.id),
    ),
  );
}

/** A full checked self-prefix stops the collector before its lookahead. Keep
 * all remaining physical candidates for the next signed read, never as rejects. */
export async function resolveBookPreviewWindow<T extends { id: string }>(
  pool: Pool,
  subjects: readonly T[],
  candidates: number,
  limit: number,
): Promise<CanonicalKeysetAdmission<T>> {
  const width = limit + 1;
  const keys = subjects.map((subject) => subject.id);
  if (
    subjects.length !== candidates ||
    candidates <= width ||
    candidates > MAPPING_PAGE ||
    new Set(keys).size !== candidates
  )
    return resolveCanonicalKeyset(pool, subjects);
  const mappings = (await readIdentityMappingWindow(pool, keys, width)).map(searchIdentityMapping);
  if (mappings.length === candidates) return admitCanonicalKeyset(subjects, mappings);
  if (
    mappings.length !== width ||
    mappings.some((m, i) => m.state !== 'mapped' || m.original !== keys[i] || m.terminal !== keys[i])
  )
    return { status: 'preparing' };
  return admitCanonicalKeyset(subjects.slice(0, width), mappings);
}

/** Ranked windows recheck the same candidates after hydration. Bind
 * both native observations to the complete mapping evidence and its ordered inputs. */
export function pairedCanonicalKeyset<T extends { id: string }>() {
  type Evidence = { originals: string[]; observation: Awaited<ReturnType<typeof observeIdentityMappingsForRecheck>> };
  let opening: Evidence[] | undefined;
  async function observe(pool: Pool, subjects: readonly T[]) {
    const pages: Evidence[] = [];
    const mappings: SearchIdentityMapping[] = [];
    for (let offset = 0; offset < subjects.length; offset += MAPPING_PAGE) {
      const originals = subjects.slice(offset, offset + MAPPING_PAGE).map(({ id }) => id);
      const observation = await observeIdentityMappingsForRecheck(pool, originals);
      pages.push({ originals, observation });
      mappings.push(...observation.mappings.map(searchIdentityMapping));
    }
    return { pages, admission: admitCanonicalKeyset(subjects, mappings) };
  }
  return {
    async open(pool: Pool, subjects: readonly T[]) {
      const result = await observe(pool, subjects);
      opening = result.pages;
      return result.admission;
    },
    async confirm(pool: Pool, subjects: readonly T[]): Promise<CanonicalKeysetAdmission<T>> {
      const result = await observe(pool, subjects);
      return isDeepStrictEqual(opening, result.pages) ? result.admission : { status: 'preparing' };
    },
  };
}

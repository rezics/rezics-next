import { createHash } from 'node:crypto';
import { ProblemError } from '../http/problem-error.ts';
import type { SearchSortValue } from './cursor.ts';
import type { SearchGeoMatch, SearchGeoObservation } from './geo-contract.ts';
import { discoveryCandidateScanBound } from './service-request.ts';

export const GEO_SEARCH_PREFIX_LIMIT = 100;
const GEO_SEARCH_ROUNDS = 3;
const GEO_CURSOR_VERSION = 'geo-v1';
const GEO_POSITION_MAX_BYTES = 768;
const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const versionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function unavailable(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function position(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Buffer.byteLength(value) <= GEO_POSITION_MAX_BYTES;
}

function basisKey(observation: SearchGeoObservation): string {
  return createHash('sha256').update(observation.basis).digest('base64url');
}

export function geoSearchAfter(observation: SearchGeoObservation, after: readonly SearchSortValue[]) {
  return [GEO_CURSOR_VERSION, basisKey(observation), ...after];
}

export function readGeoSearchAfter(observation: SearchGeoObservation, after: readonly SearchSortValue[]) {
  if (after[0] !== GEO_CURSOR_VERSION || after[1] !== basisKey(observation))
    throw new ProblemError('search_restart_required');
  return after.slice(2);
}

async function prefix(geo: SearchGeoObservation, after: string | null, limit: number) {
  if (!geo.prefix) unavailable();
  const page = await geo.prefix(after, limit);
  const ids = new Set<string>();
  const positions = new Set(after === null ? [] : [after]);
  if (
    !Array.isArray(page?.candidates) ||
    typeof page.exhausted !== 'boolean' ||
    page.candidates.length > limit ||
    (!page.exhausted && page.candidates.length === 0 && (!position(page.frontier) || page.frontier === after)) ||
    (page.frontier !== undefined && (page.exhausted || page.candidates.length !== 0))
  )
    unavailable();
  for (const value of page.candidates) {
    if (
      !subjectId.test(value.subjectId) ||
      !position(value.after) ||
      ids.has(value.subjectId) ||
      positions.has(value.after)
    )
      unavailable();
    ids.add(value.subjectId);
    positions.add(value.after);
  }
  return page;
}

/** A small complete geographic population can be restricted before native ranking. */
export async function searchGeoCohort(geo: SearchGeoObservation): Promise<readonly string[] | undefined> {
  try {
    if (geo.cohort) {
      const cohort = await geo.cohort();
      if (
        cohort &&
        (cohort.length > GEO_SEARCH_PREFIX_LIMIT ||
          cohort.some((id) => !subjectId.test(id)) ||
          new Set(cohort).size !== cohort.length)
      )
        unavailable();
      return cohort;
    }
    if (!geo.prefix) return undefined;
    const page = await prefix(geo, null, GEO_SEARCH_PREFIX_LIMIT);
    return page.exhausted ? page.candidates.map(({ subjectId: id }) => id) : undefined;
  } catch (error) {
    // The native ranked stream can still check exact geography in bounded Subject batches.
    if (error instanceof ProblemError && error.code === 'index_not_ready') return undefined;
    throw error;
  }
}

export async function matchSearchGeo(geo: SearchGeoObservation, ids: readonly string[]) {
  const matched = new Map<string, SearchGeoMatch>();
  const unique = [...new Set(ids)];
  for (let start = 0; start < unique.length; start += GEO_SEARCH_PREFIX_LIMIT) {
    const batch = unique.slice(start, start + GEO_SEARCH_PREFIX_LIMIT);
    const expected = new Set(batch);
    for (const [id, location] of await geo.match(batch)) {
      if (
        !expected.has(id) ||
        !versionId.test(location.versionId) ||
        (location.distanceMeters !== undefined &&
          (!Number.isFinite(location.distanceMeters) || location.distanceMeters < 0))
      )
        unavailable();
      matched.set(id, location);
    }
  }
  return matched;
}

/** Apply current Search predicates within each bounded native Geo prefix before settling the page. */
export type GeoDistanceProgress = Readonly<{
  frontier: string;
  ids: readonly string[];
  lastAccepted: string | null;
}>;

export async function readGeoDistancePage<Value>(input: {
  geo: SearchGeoObservation;
  after?: readonly SearchSortValue[];
  limit: number;
  progress?: GeoDistanceProgress;
  saveProgress?(progress: GeoDistanceProgress): Promise<void>;
  readCandidates(ids: readonly string[]): Promise<ReadonlyMap<string, Value>>;
}) {
  const { geo, limit, readCandidates } = input;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Invalid Geo Search page size');
  const afterValue = input.after?.[0];
  if (input.after !== undefined && (input.after.length !== 1 || !position(afterValue)))
    throw new ProblemError('search_restart_required');
  const { progress } = input;
  if (
    progress &&
    (!position(progress.frontier) ||
      progress.frontier === afterValue ||
      progress.ids.length > limit ||
      new Set(progress.ids).size !== progress.ids.length ||
      progress.ids.some((id) => !subjectId.test(id)) ||
      (progress.ids.length ? !position(progress.lastAccepted) : progress.lastAccepted !== null))
  )
    unavailable();
  const initial = progress?.frontier ?? (typeof afterValue === 'string' ? afterValue : null);
  let after = initial;
  let remaining = discoveryCandidateScanBound(limit);
  const retained = progress?.ids ?? [];
  const values: Value[] = [];
  const ids = [...retained];
  const seen = new Set(ids);
  let lastAccepted = progress?.lastAccepted ?? null;
  async function acceptedValues() {
    if (!retained.length) return values;
    const current = await readCandidates(retained);
    return [
      ...retained.map((id) => {
        const value = current.get(id);
        if (value === undefined) throw new ProblemError('search_restart_required');
        return value;
      }),
      ...values,
    ];
  }
  for (let round = 0; round < GEO_SEARCH_ROUNDS && remaining > 0; round++) {
    const size = Math.min(GEO_SEARCH_PREFIX_LIMIT, 2 * Math.max(1, limit - ids.length) + 1, remaining);
    const page = await prefix(geo, after, size);
    remaining -= page.candidates.length;
    const accepted = page.candidates.length
      ? await readCandidates(page.candidates.map(({ subjectId: id }) => id))
      : new Map<string, Value>();
    for (const candidate of page.candidates) {
      if (seen.has(candidate.subjectId)) unavailable();
      seen.add(candidate.subjectId);
      const value = accepted.get(candidate.subjectId);
      if (value === undefined) continue;
      if (ids.length === limit)
        return { values: await acceptedValues(), exhausted: false as const, after: [lastAccepted!] };
      values.push(value);
      ids.push(candidate.subjectId);
      lastAccepted = candidate.after;
    }
    const tail = page.candidates.at(-1);
    if (page.exhausted) {
      return { values: await acceptedValues(), exhausted: true as const, after: undefined };
    }
    after = tail?.after ?? page.frontier ?? after;
  }
  if (input.saveProgress && after !== null && after !== initial)
    await input.saveProgress({ frontier: after, ids, lastAccepted });
  unavailable();
}

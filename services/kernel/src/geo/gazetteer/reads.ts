import type { PlaceBoundary, PlaceBoundaryCandidateRef } from './boundary-contract.ts';
import type { Pool } from 'pg';
import { deadlineFor } from '../../request/deadline.ts';
import { withBoundedReadConnection } from '../../database/pool.ts';
import { PLACE_LOOKUP_MAX_LIMIT, type PlaceLookupPorts } from './lookup.ts';
import { findTextPlaces, readCurrentRow, selectedGeometry, selectedPlace, type SelectedRow } from './store.ts';
import type {
  PlaceDetails,
  PlaceGeometrySource,
  PlaceDetailsInput,
  PlaceSnapshot,
  PlaceSource,
  PlaceVersionRef,
} from './contract.ts';

export type PlaceReadEvidence = {
  /** Requires a readable, current native Subject with no redirect. */
  canReadSubject(subjectId: string): Promise<boolean>;
  isSourceCurrent(source: PlaceGeometrySource): Promise<boolean>;
  findNearby: PlaceLookupPorts['findNearby'];
};
export type PlaceCandidateRef = { subjectId: string; candidateId: string };

async function sourcesCurrent(
  row: SelectedRow,
  evidence: Pick<PlaceReadEvidence, 'isSourceCurrent'>,
): Promise<boolean> {
  return (
    (await evidence.isSourceCurrent(row.snapshot.source)) &&
    (!row.boundary_source || (await evidence.isSourceCurrent(row.boundary_source)))
  );
}

export function createPlaceLookupPorts(
  pool: Pool,
  evidence: PlaceReadEvidence,
  deadline = deadlineFor(2000),
): PlaceLookupPorts {
  return {
    findText: (input) => withBoundedReadConnection(pool, deadline, (client) => findTextPlaces(client, input)),
    findNearby: (input) => evidence.findNearby(input),
    canReadSubject: (id) => evidence.canReadSubject(id),
    async readCurrent(subjectId) {
      if (!(await evidence.canReadSubject(subjectId))) return null;
      const select = () => withBoundedReadConnection(pool, deadline, (client) => readCurrentRow(client, subjectId));
      const row = await select();
      if (!row || !(await sourcesCurrent(row, evidence)) || !(await evidence.canReadSubject(subjectId))) return null;
      const current = await select();
      return current?.version_id === row.version_id ? selectedPlace(row) : null;
    },
  };
}

export async function readPlaceCandidate(
  pool: Pool,
  input: PlaceCandidateRef,
  evidence: PlaceReadEvidence,
  deadline = deadlineFor(2000),
): Promise<(PlaceCandidateRef & { snapshot: PlaceSnapshot; currentVersionId: string | null }) | null> {
  const { subjectId, candidateId } = input;
  if (!(await evidence.canReadSubject(subjectId))) return null;
  const result = await withBoundedReadConnection(pool, deadline, async (client) =>
    client.query<{ snapshot: PlaceSnapshot; current_version_id: string | null }>(
      `SELECT c.snapshot, h.version_id AS current_version_id
       FROM geo.gazetteer_candidate c LEFT JOIN geo.gazetteer_head h USING(subject_id)
       WHERE c.subject_id = $1 AND c.candidate_id = $2`,
      [subjectId, candidateId],
    ),
  );
  const row = result.rows[0];
  if (!row || !(await evidence.isSourceCurrent(row.snapshot.source)) || !(await evidence.canReadSubject(subjectId)))
    return null;
  return { subjectId, candidateId, snapshot: row.snapshot, currentVersionId: row.current_version_id };
}

export async function readPlaceDetails(
  pool: Pool,
  { subjectId, versionId }: PlaceDetailsInput,
  evidence: Pick<PlaceReadEvidence, 'canReadSubject' | 'isSourceCurrent'>,
  deadline = deadlineFor(2000),
): Promise<PlaceDetails | null> {
  if (!(await evidence.canReadSubject(subjectId))) return null;
  const read = () => withBoundedReadConnection(pool, deadline, (client) => readCurrentRow(client, subjectId));
  const row = await read();
  if (!row || (versionId !== undefined && row.version_id !== versionId)) return null;
  const selected = selectedPlace(row);
  const parents: string[] = [];
  for (const parent of selected.parents) {
    if (await evidence.canReadSubject(parent)) parents.push(parent);
  }
  if (!(await evidence.canReadSubject(subjectId)) || !(await sourcesCurrent(row, evidence))) return null;
  if ((await read())?.version_id !== row.version_id) return null;
  return {
    ...selected,
    parents,
    source: row.snapshot.source,
    citation: row.snapshot.citation,
    ...(row.boundary_source && row.boundary_citation
      ? { geometrySource: row.boundary_source, geometryCitation: row.boundary_citation }
      : {}),
  };
}

export async function readPlaceBoundaryCandidate(
  pool: Pool,
  input: PlaceBoundaryCandidateRef,
  evidence: PlaceReadEvidence,
  deadline = deadlineFor(2000),
): Promise<(PlaceBoundaryCandidateRef & { boundary: PlaceBoundary }) | null> {
  if (!(await evidence.canReadSubject(input.subjectId))) return null;
  const { rows } = await withBoundedReadConnection(pool, deadline, (client) =>
    client.query<{ snapshot: PlaceBoundary }>(
      'SELECT snapshot FROM geo.gazetteer_boundary_candidate WHERE subject_id = $1 AND candidate_id = $2',
      [input.subjectId, input.boundaryCandidateId],
    ),
  );
  const boundary = rows[0]?.snapshot;
  if (
    !boundary ||
    !(await evidence.isSourceCurrent(boundary.source)) ||
    !(await evidence.canReadSubject(input.subjectId))
  )
    return null;
  return { ...input, boundary };
}

/** Core discovery returns candidates. The active directory selection governs its disclosure. */
export async function readPlaceGeometryPins(
  pool: Pool,
  exactVersions: readonly PlaceVersionRef[],
  evidence: Pick<PlaceReadEvidence, 'canReadSubject' | 'isSourceCurrent'>,
  deadline = deadlineFor(2000),
  scope: { administrativeArea?: string } = {},
): Promise<Set<string>> {
  if (exactVersions.length > PLACE_LOOKUP_MAX_LIMIT) throw new RangeError('Too many place geometry references');
  if (!exactVersions.length || (scope.administrativeArea && !(await evidence.canReadSubject(scope.administrativeArea))))
    return new Set();
  const requested = new Map<string, string | null>();
  for (const { subjectId, versionId } of exactVersions) {
    const previous = requested.get(subjectId);
    requested.set(subjectId, previous === undefined || previous === versionId ? versionId : null);
  }
  const readableRequests = [...requested].filter((entry): entry is [string, string] => entry[1] !== null);
  if (!readableRequests.length) return new Set();
  const ids = readableRequests.map(([subjectId]) => subjectId);
  const versions = readableRequests.map(([, versionId]) => versionId);
  const readPins = () =>
    withBoundedReadConnection(pool, deadline, async (client) =>
      client.query<{
        subject_id: string;
        version_id: string;
        geometry_version_id: string;
        source: PlaceSource;
        boundary_source: PlaceBoundary['source'] | null;
      }>(
        `SELECT h.subject_id, h.version_id, v.geometry_version_id, c.snapshot->'source' AS source, b.snapshot->'source' AS boundary_source
         FROM unnest($1::uuid[], $2::uuid[]) input(subject_id, geometry_version_id)
         JOIN geo.gazetteer_head h USING(subject_id)
         JOIN geo.gazetteer_version v USING(version_id)
         JOIN geo.gazetteer_candidate c ON c.candidate_id = v.candidate_id
         LEFT JOIN geo.gazetteer_boundary_candidate b ON b.candidate_id = v.boundary_candidate_id
         WHERE h.retirement IS NULL AND v.geometry_version_id = input.geometry_version_id
           AND ($3::uuid IS NULL OR $3::uuid = ANY(v.parents))`,
        [ids, versions, scope.administrativeArea ?? null],
      ),
    );
  const allowed = new Map<string, string>();
  for (const row of (await readPins()).rows) {
    if (
      (await evidence.canReadSubject(row.subject_id)) &&
      (await evidence.isSourceCurrent(row.source)) &&
      (!row.boundary_source || (await evidence.isSourceCurrent(row.boundary_source)))
    )
      allowed.set(row.subject_id, row.version_id);
  }
  if (!allowed.size || (scope.administrativeArea && !(await evidence.canReadSubject(scope.administrativeArea))))
    return new Set();
  const result = new Set<string>();
  for (const row of (await readPins()).rows) {
    if (allowed.get(row.subject_id) === row.version_id) result.add(row.subject_id);
  }
  return result;
}

/** Internal immutable geometry evidence for the projection and subscription consumers. */
export async function readAdoptedPlaceVersion(
  pool: Pool,
  { subjectId, versionId }: PlaceVersionRef,
  deadline = deadlineFor(2000),
) {
  const { rows } = await withBoundedReadConnection(pool, deadline, (client) =>
    client.query<{
      snapshot: PlaceSnapshot;
      boundary: PlaceBoundary | null;
      geometry_version_id: string | null;
      geometry_claim_id: string | null;
    }>(
      `SELECT c.snapshot, b.snapshot AS boundary, v.geometry_version_id, v.geometry_claim_id
       FROM geo.gazetteer_version v JOIN geo.gazetteer_candidate c ON c.candidate_id = v.candidate_id
       LEFT JOIN geo.gazetteer_boundary_candidate b ON b.candidate_id = v.boundary_candidate_id
       WHERE v.subject_id = $1 AND v.version_id = $2`,
      [subjectId, versionId],
    ),
  );
  const row = rows[0];
  if (!row) return null;
  const exact = selectedGeometry(row.snapshot, row.geometry_claim_id, row.boundary);
  return {
    subjectId,
    versionId,
    source: exact?.source ?? row.snapshot.source,
    citation: exact?.citation ?? row.snapshot.citation,
    location:
      row.geometry_version_id && exact
        ? {
            subjectId,
            versionId: row.geometry_version_id,
            space: 'earth' as const,
            geometry: exact.geometry,
            accuracyMeters: exact.accuracyMeters,
          }
        : null,
  };
}

/** Returns an internal candidate cohort only after proving the bounded parent range is complete. */
export async function readPlaceAdministrativeCandidates(
  pool: Pool,
  area: string,
  limit: number,
  deadline = deadlineFor(2000),
): Promise<readonly string[] | undefined> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 512)
    throw new RangeError('Invalid administrative candidate bound');
  const { rows } = await withBoundedReadConnection(pool, deadline, (client) =>
    client.query<{ subject_id: string }>(
      `SELECT DISTINCT subject_id FROM geo.gazetteer_search_parent
       WHERE parent_id = $1 ORDER BY subject_id LIMIT $2`,
      [area, limit + 1],
    ),
  );
  return rows.length > limit ? undefined : rows.map(({ subject_id }) => subject_id);
}

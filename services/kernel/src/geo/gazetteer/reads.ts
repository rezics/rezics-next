import type { Pool } from 'pg';
import { deadlineFor } from '../../request/deadline.ts';
import { withBoundedReadConnection } from '../../database/pool.ts';
import { PLACE_LOOKUP_MAX_LIMIT, type PlaceLookupPorts } from './lookup.ts';
import { findTextPlaces, readCurrentRow, selectedPlace } from './store.ts';
import type { PlaceDetails, PlaceDetailsInput, PlaceSnapshot, PlaceSource, PlaceVersionRef } from './contract.ts';

export type PlaceReadEvidence = {
  /** Requires a readable, current native Subject with no redirect. */
  canReadSubject(subjectId: string): Promise<boolean>;
  isSourceCurrent(source: PlaceSource): Promise<boolean>;
  findNearby: PlaceLookupPorts['findNearby'];
};
export type PlaceCandidateRef = { subjectId: string; candidateId: string };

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
      if (!row || !(await evidence.isSourceCurrent(row.snapshot.source)) || !(await evidence.canReadSubject(subjectId)))
        return null;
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
  if (!(await evidence.canReadSubject(subjectId)) || !(await evidence.isSourceCurrent(row.snapshot.source)))
    return null;
  if ((await read())?.version_id !== row.version_id) return null;
  return { ...selected, parents, source: row.snapshot.source, citation: row.snapshot.citation };
}

/** Core discovery returns candidates. The active directory selection governs its disclosure. */
export async function readPlaceGeometryPins(
  pool: Pool,
  exactVersions: readonly PlaceVersionRef[],
  evidence: Pick<PlaceReadEvidence, 'canReadSubject' | 'isSourceCurrent'>,
  deadline = deadlineFor(2000),
): Promise<Set<string>> {
  if (exactVersions.length > PLACE_LOOKUP_MAX_LIMIT) throw new RangeError('Too many place geometry references');
  if (!exactVersions.length) return new Set();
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
      client.query<{ subject_id: string; version_id: string; geometry_version_id: string; source: PlaceSource }>(
        `SELECT h.subject_id, h.version_id, v.geometry_version_id, c.snapshot->'source' AS source
         FROM unnest($1::uuid[], $2::uuid[]) input(subject_id, geometry_version_id)
         JOIN geo.gazetteer_head h USING(subject_id)
         JOIN geo.gazetteer_version v USING(version_id)
         JOIN geo.gazetteer_candidate c USING(candidate_id)
         WHERE h.retirement IS NULL AND v.geometry_version_id = input.geometry_version_id`,
        [ids, versions],
      ),
    );
  const allowed = new Map<string, string>();
  for (const row of (await readPins()).rows) {
    if ((await evidence.canReadSubject(row.subject_id)) && (await evidence.isSourceCurrent(row.source)))
      allowed.set(row.subject_id, row.version_id);
  }
  if (!allowed.size) return new Set();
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
    client.query<{ snapshot: PlaceSnapshot; geometry_version_id: string | null; geometry_claim_id: string | null }>(
      `SELECT c.snapshot, v.geometry_version_id, v.geometry_claim_id
       FROM geo.gazetteer_version v JOIN geo.gazetteer_candidate c USING(candidate_id)
       WHERE v.subject_id = $1 AND v.version_id = $2`,
      [subjectId, versionId],
    ),
  );
  const row = rows[0];
  if (!row) return null;
  const point = row.snapshot.points.find((entry) => entry.claimId === row.geometry_claim_id);
  return {
    subjectId,
    versionId,
    source: row.snapshot.source,
    citation: row.snapshot.citation,
    location:
      row.geometry_version_id && point
        ? {
            subjectId,
            versionId: row.geometry_version_id,
            space: 'earth' as const,
            geometry: { type: 'Point' as const, coordinates: point.coordinates },
            accuracyMeters: point.accuracyMeters,
          }
        : null,
  };
}

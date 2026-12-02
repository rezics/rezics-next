import type { SQL } from 'bun';
import { createHash } from 'node:crypto';

import { GeoInputError, type GeoInvalidation, type GeoSelection, type GeoWriteResult } from './contract';

type Fence = { revision: string; fingerprint: string; version_id: string | null };
type ProjectionChange = { kind: 'selected'; versionId: string } | { kind: 'invalidated'; versionId: null };

function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

async function lockFence(tx: SQL, subjectId: string): Promise<Fence | undefined> {
  // An unseen Subject has no row to lock. Normalize the UUID before taking the transaction lock.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended('geo-projection:' || ${subjectId}::uuid::text, 0))`;
  const [fence] = await tx<Fence[]>`
    SELECT fence.revision::text, fence.fingerprint, location.version_id
    FROM geo.projection_fence AS fence
    LEFT JOIN geo.location AS location USING (subject_id)
    WHERE fence.subject_id = ${subjectId}::uuid
  `;
  return fence;
}

function replayStatus(fence: Fence | undefined, revision: string, operation: string): GeoWriteResult | undefined {
  if (!fence || BigInt(fence.revision) < BigInt(revision)) return;
  if (fence.revision !== revision) return { status: 'stale' };
  return { status: fence.fingerprint === operation ? 'unchanged' : 'conflict' };
}

async function advanceFence(
  tx: SQL,
  subjectId: string,
  revision: string,
  operation: string,
  previousVersionId: string | null,
  change: ProjectionChange,
): Promise<void> {
  await tx`
    INSERT INTO geo.projection_fence (subject_id, revision, fingerprint)
    VALUES (${subjectId}::uuid, ${revision}::bigint, ${operation})
    ON CONFLICT (subject_id) DO UPDATE SET revision = EXCLUDED.revision, fingerprint = EXCLUDED.fingerprint
  `;
  const [emitted] = await tx<{ generation: string }[]>`
    WITH bumped AS (
      UPDATE geo.projection_state SET generation = generation + 1 WHERE singleton RETURNING generation
    )
    INSERT INTO geo.projection_change (generation, subject_id, kind, previous_version_id, version_id)
    SELECT generation, ${subjectId}::uuid, ${change.kind}, ${previousVersionId}::uuid, ${change.versionId}::uuid
    FROM bumped
    RETURNING generation::text
  `;
  if (!emitted) throw new Error('Geo projection state is missing.');
}

export async function selectGeoLocation(db: SQL, input: GeoSelection): Promise<GeoWriteResult> {
  const { subjectId, versionId, revision, accuracyMeters, source, observedAt } = input;
  const validFrom = input.validFrom ?? null;
  const validUntil = input.validUntil ?? null;
  const geometry = JSON.stringify({ type: input.geometry.type, coordinates: input.geometry.coordinates });
  const version = fingerprint([
    input.space,
    geometry,
    accuracyMeters,
    source.provider,
    source.recordId,
    source.revision,
    observedAt,
    validFrom,
    validUntil,
  ]);
  const operation = fingerprint(['select', versionId.toLowerCase(), version]);

  return db.begin('isolation level read committed', async (tx): Promise<GeoWriteResult> => {
    const fence = await lockFence(tx, subjectId);
    const replay = replayStatus(fence, revision, operation);
    if (replay) return replay;

    await tx`
      INSERT INTO geo.version_fingerprint (subject_id, version_id, fingerprint)
      VALUES (${subjectId}::uuid, ${versionId}::uuid, ${version})
      ON CONFLICT (subject_id, version_id) DO NOTHING
    `;
    const [retained] = await tx<{ fingerprint: string }[]>`
      SELECT fingerprint FROM geo.version_fingerprint
      WHERE subject_id = ${subjectId}::uuid AND version_id = ${versionId}::uuid
    `;
    if (retained?.fingerprint !== version) return { status: 'conflict' };

    const [selected] = await tx<{ subject_id: string }[]>`
      WITH candidate AS MATERIALIZED (
        SELECT public.ST_SetSRID(public.ST_GeomFromGeoJSON(${geometry}::text), 4326) AS shape
      )
      INSERT INTO geo.location (
        subject_id, version_id, revision, shape, accuracy_meters, source_provider, source_record_id, source_revision,
        observed_at, valid_from, valid_until
      )
      SELECT
        ${subjectId}::uuid, ${versionId}::uuid, ${revision}::bigint, shape, ${accuracyMeters}::double precision,
        ${source.provider}, ${source.recordId}, ${source.revision},
        ${observedAt}::timestamptz, ${validFrom}::timestamptz, ${validUntil}::timestamptz
      FROM candidate
      WHERE public.ST_NDims(shape) = 2 AND NOT public.ST_IsEmpty(shape) AND public.ST_IsValid(shape, 0)
        AND public.ST_XMin(shape) >= -180 AND public.ST_XMax(shape) <= 180
        AND public.ST_YMin(shape) >= -90 AND public.ST_YMax(shape) <= 90
      ON CONFLICT (subject_id) DO UPDATE SET
        version_id = EXCLUDED.version_id, revision = EXCLUDED.revision, shape = EXCLUDED.shape,
        accuracy_meters = EXCLUDED.accuracy_meters, source_provider = EXCLUDED.source_provider,
        source_record_id = EXCLUDED.source_record_id, source_revision = EXCLUDED.source_revision,
        observed_at = EXCLUDED.observed_at, valid_from = EXCLUDED.valid_from, valid_until = EXCLUDED.valid_until
      RETURNING subject_id
    `;
    if (!selected) throw new GeoInputError('Geometry is empty, out of range, or topologically invalid.');

    await tx`DELETE FROM geo.location_part WHERE subject_id = ${subjectId}::uuid`;
    await tx`
      INSERT INTO geo.location_part (subject_id, part_index, shape)
      SELECT location.subject_id, COALESCE(part.path[1], 1), part.geom
      FROM geo.location AS location
      CROSS JOIN LATERAL public.ST_Dump(location.shape) AS part
      WHERE location.subject_id = ${subjectId}::uuid
        AND public.GeometryType(location.shape) IN ('POLYGON', 'MULTIPOLYGON')
    `;
    await advanceFence(tx, subjectId, revision, operation, fence?.version_id ?? null, { kind: 'selected', versionId });
    return { status: 'applied' };
  });
}

export async function invalidateGeoLocation(db: SQL, input: GeoInvalidation): Promise<GeoWriteResult> {
  const { subjectId, revision } = input;
  const operation = fingerprint(['invalidate']);

  return db.begin('isolation level read committed', async (tx): Promise<GeoWriteResult> => {
    const fence = await lockFence(tx, subjectId);
    const replay = replayStatus(fence, revision, operation);
    if (replay) return replay;

    await tx`DELETE FROM geo.location WHERE subject_id = ${subjectId}::uuid`;
    await advanceFence(tx, subjectId, revision, operation, fence?.version_id ?? null, {
      kind: 'invalidated',
      versionId: null,
    });
    return { status: 'applied' };
  });
}

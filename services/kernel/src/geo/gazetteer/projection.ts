import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../../database/pool.ts';
import { deadlineFor } from '../../request/deadline.ts';
import type { PlaceSnapshot } from './contract.ts';

type PointSelection = {
  subjectId: string;
  versionId: string;
  revision: string;
  space: 'earth';
  observedAt: string;
  geometry: { type: 'Point'; coordinates: [number, number] };
  accuracyMeters: number | null;
  source: { provider: string; recordId: string; revision: string };
};

export type GazetteerProjectionPort = {
  select(input: PointSelection): Promise<{ status: 'applied' | 'unchanged' | 'stale' | 'conflict' }>;
  invalidate(input: {
    subjectId: string;
    revision: string;
  }): Promise<{ status: 'applied' | 'unchanged' | 'stale' | 'conflict' }>;
};

/** Replay the current authoritative revision so late deliveries can never revive an obsolete selection. */
export async function projectPlaceSelection(
  pool: Pool,
  core: GazetteerProjectionPort,
  subjectId: string,
  deadline = deadlineFor(2000),
): Promise<void> {
  const { rows } = await withBoundedReadConnection(pool, deadline, (client) =>
    client.query<{
      generation: string;
      geometry_version_id: string | null;
      geometry_claim_id: string | null;
      snapshot: PlaceSnapshot;
      selected_at: Date;
    }>(
      `SELECT h.generation, CASE WHEN h.retirement IS NULL THEN v.geometry_version_id END AS geometry_version_id,
           v.geometry_claim_id, c.snapshot, v.selected_at
       FROM geo.gazetteer_head h JOIN geo.gazetteer_version v USING(version_id)
       JOIN geo.gazetteer_candidate c USING(candidate_id)
       WHERE h.subject_id = $1`,
      [subjectId],
    ),
  );
  const head = rows[0];
  if (!head) throw new Error('Gazetteer selection event has no retained authority');
  const base = { subjectId, revision: head.generation };
  const point = head.snapshot.points.find(({ claimId }) => claimId === head.geometry_claim_id);
  if (head.geometry_version_id && !point) throw new Error('Gazetteer selected shape is unavailable');
  const source = head.snapshot.source;
  const result =
    head.geometry_version_id && point
      ? await core.select({
          ...base,
          versionId: head.geometry_version_id,
          space: 'earth',
          observedAt: head.selected_at.toISOString(),
          geometry: { type: 'Point', coordinates: point.coordinates },
          accuracyMeters: point.accuracyMeters,
          source: { provider: source.source, recordId: source.external_id, revision: source.record_revision },
        })
      : await core.invalidate(base);
  if (result.status === 'conflict') throw new Error('Geo projection has a different selection at the same revision');
}

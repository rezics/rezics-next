-- Exact physical snapshot read across colocated logical homes. Each row is
-- independently addressed by the full primary key.
SELECT requested.route, requested.source, requested.external_id, requested.field_group,
       fence.taken_down AS "takenDown", fence.security_revision::text AS "securityRevision",
       fence.taken_down_at::text AS "takenDownAt", fence.takedown_id AS "takedownId"
FROM jsonb_to_recordset(:tuples::jsonb) AS requested(
  route integer, source text, external_id text, field_group text
)
CROSS JOIN LATERAL (
  SELECT taken_down, security_revision, taken_down_at, takedown_id
  FROM content.source_fences AS stored
  WHERE stored.route = requested.route AND stored.source = requested.source COLLATE "C"
    AND stored.external_id = requested.external_id COLLATE "C"
    AND stored.field_group = requested.field_group COLLATE "C"
  LIMIT 1
) AS fence;

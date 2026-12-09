-- Return the addressed home even when no fence exists for the requested key.
WITH requested AS MATERIALIZED (
  SELECT * FROM jsonb_to_recordset(:tuples::jsonb) AS tuple(
    route integer, source text, external_id text, field_group text
  )
), homes AS MATERIALIZED (
  SELECT keys.partition_no, COALESCE(home.active, false) AS active
  FROM (SELECT DISTINCT route / 16 AS partition_no FROM requested) keys
  LEFT JOIN LATERAL (
    SELECT p.write_state = 'active' AS active
    FROM core.partition p WHERE p.partition_no = keys.partition_no
    LIMIT 1
  ) AS home ON true
)
SELECT requested.route, requested.source, requested.external_id, requested.field_group,
       homes.active AS "ownerActive", fence.taken_down AS "takenDown",
       fence.security_revision::text AS "securityRevision", fence.taken_down_at::text AS "takenDownAt",
       fence.takedown_id AS "takedownId"
FROM requested JOIN homes ON homes.partition_no = requested.route / 16
LEFT JOIN LATERAL (
  SELECT taken_down, security_revision, taken_down_at, takedown_id
  FROM content.source_fences AS stored
  WHERE homes.active AND stored.route = requested.route AND stored.source = requested.source COLLATE "C"
    AND stored.external_id = requested.external_id COLLATE "C"
    AND stored.field_group = requested.field_group COLLATE "C"
  LIMIT 1
) AS fence ON true;

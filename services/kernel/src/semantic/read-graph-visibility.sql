-- Only nodes expanded next need a cursor epoch. Keep visible endpoints even if their
-- home metadata is absent. Only their outgoing requests need to be skipped.
SELECT visible.id, metadata.epoch
FROM jsonb_to_recordset(:keys::jsonb) AS requested(ordinal integer, id uuid, route integer, home integer)
CROSS JOIN LATERAL (
  SELECT s.subject_id::text AS id
  FROM semantic.subject AS s
  WHERE s.route = requested.route AND s.subject_id = requested.id
    AND s.route >= requested.home * 16 AND s.route < (requested.home + 1) * 16
    AND s.visibility = 'visible'
  LIMIT 1
) AS visible
LEFT JOIN LATERAL (
  SELECT p.epoch
  FROM core.partition AS p
  WHERE :expand::boolean AND p.partition_no = requested.home
  LIMIT 1
) AS metadata ON true
ORDER BY requested.ordinal;

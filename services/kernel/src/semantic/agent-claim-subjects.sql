-- Exact active catalogue endpoints only. A redirect must never silently change
-- the identity a person claimed or the name on a manuscript.
WITH input AS NOT MATERIALIZED (SELECT :partition_no::integer AS home)
SELECT requested.id::text AS id, s.type, label.name AS label,
       a.account_id IS NOT NULL AS linked, COALESCE(a.verified, false) AS verified
FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS requested(route, id)
CROSS JOIN input
JOIN LATERAL (
  SELECT type FROM semantic.subject
  WHERE route = requested.route AND subject_id = requested.id
    AND visibility = 'visible' AND type IN ('schema:Person', 'schema:Organization')
  LIMIT 1
) AS s ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE route = requested.route AND subject_id = requested.id
  ORDER BY sequence DESC LIMIT 1
) AS redirect ON true
LEFT JOIN LATERAL (
  SELECT account_id, verified FROM semantic.account_agent_subject
  WHERE route = requested.route AND subject_id = requested.id
  LIMIT 1
) AS a ON true
LEFT JOIN LATERAL (
  SELECT body #>> '{}' AS name FROM semantic.current_label_fact
  WHERE route = requested.route AND subject_id = requested.id AND jsonb_typeof(body) = 'string'
  ORDER BY (language = 'und') DESC, language LIMIT 1
) AS label ON true
WHERE requested.route >= input.home * 16 AND requested.route < (input.home + 1) * 16
  AND redirect.target IS NULL;

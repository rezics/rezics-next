WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :created_at::timestamptz AS after_at,
         :report_id::uuid AS after_id, :oldest::boolean AS oldest, :limit::integer AS page_limit
), kinds(target_kind) AS (
  VALUES ('subject'::text), ('space'::text), ('realm'::text)
)
SELECT candidate.* FROM kinds
CROSS JOIN LATERAL (
(SELECT r.report_route, r.report_id, r.target_kind, r.subject_id AS target_id,
        to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
 FROM content.catalogue_report_candidate r
 WHERE r.route = (SELECT route FROM input) AND r.target_kind = kinds.target_kind AND NOT (SELECT oldest FROM input)
   AND (r.created_at, r.report_id) < ((SELECT after_at FROM input), (SELECT after_id FROM input))
 ORDER BY r.created_at DESC, r.report_id DESC LIMIT (SELECT page_limit FROM input))
UNION ALL
(SELECT r.report_route, r.report_id, r.target_kind, r.subject_id AS target_id,
        to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
 FROM content.catalogue_report_candidate r
 WHERE r.route = (SELECT route FROM input) AND r.target_kind = kinds.target_kind AND (SELECT oldest FROM input)
   AND (r.created_at, r.report_id) > ((SELECT after_at FROM input), (SELECT after_id FROM input))
 ORDER BY r.created_at ASC, r.report_id ASC LIMIT (SELECT page_limit FROM input))
) AS candidate
ORDER BY CASE WHEN (SELECT oldest FROM input) THEN candidate.created_at END ASC,
         CASE WHEN NOT (SELECT oldest FROM input) THEN candidate.created_at END DESC,
         CASE WHEN (SELECT oldest FROM input) THEN candidate.report_id END ASC,
         CASE WHEN NOT (SELECT oldest FROM input) THEN candidate.report_id END DESC
LIMIT (SELECT page_limit FROM input);

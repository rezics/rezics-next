WITH input AS NOT MATERIALIZED (
  SELECT :partition_no::integer AS home, :route::integer AS route, :subject_id::uuid AS id,
         :properties::text[] AS properties
)
SELECT p.epoch, s.subject_id::text AS id, s.route, s.type, s.visibility,
       s.security_revision::text AS "securityRevision", s.current_release AS "currentRelease",
       redirect.target::text AS redirect, COALESCE(state.ready, false) AS selection_ready,
       revision.revision AS current_revision,
       EXISTS (
         SELECT FROM semantic.definition_release d
         WHERE d.route = 0 AND d.digest = s.current_release
       ) AS has_base_release,
       NOT EXISTS (
         SELECT FROM semantic.search_selected selected
         WHERE selected.route = s.route AND selected.subject_id = s.subject_id
           AND selected.active AND selected.property = ANY(input.properties)
       ) AS no_credit_keys
FROM input
JOIN core.partition p ON p.partition_no = input.home AND p.write_state <> 'moved'
JOIN semantic.search_subject s ON (s.route, s.subject_id) = (input.route, input.id)
  AND s.route >= input.home * 16 AND s.route < (input.home + 1) * 16
LEFT JOIN semantic.search_selection_state state ON (state.route, state.subject_id) = (s.route, s.subject_id)
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE (route, subject_id) = (s.route, s.subject_id)
    AND route >= input.home * 16 AND route < (input.home + 1) * 16
  ORDER BY sequence DESC LIMIT 1
) redirect ON true
LEFT JOIN LATERAL (
  SELECT revision FROM semantic.revision
  WHERE (route, subject_id) = (s.route, s.subject_id)
    AND route >= input.home * 16 AND route < (input.home + 1) * 16
  ORDER BY revision DESC LIMIT 1
) revision ON true
LIMIT 1;

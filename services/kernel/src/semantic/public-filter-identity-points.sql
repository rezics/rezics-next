-- Each row belongs to the requested Subject, its active home and that home's privacy head.
WITH request_options AS (
  SELECT :book_terms::boolean AS book_terms,
         :book_access_deadline::nullable(timestamptz) AS book_access_deadline,
         :verified_book_release::nullable(text) AS verified_book_release
),
book_definition AS MATERIALIZED (
  SELECT digest, head
  FROM semantic.definition_activation
  WHERE (SELECT book_terms FROM request_options) AND route = 0
  ORDER BY head DESC
  LIMIT 1
),
book_access AS MATERIALIZED (
  SELECT transaction_timestamp()::text AS observed_at,
         clock_timestamp() < request_options.book_access_deadline AS live
  FROM request_options
  JOIN core.partition owner ON owner.partition_no = 0 AND owner.write_state = 'active'
  JOIN semantic.definition_release release ON release.route = 0 AND release.digest = request_options.verified_book_release
  WHERE request_options.book_access_deadline IS NOT NULL
)
SELECT s.route, s.subject_id::text AS id, s.type, s.visibility, s.security_revision::text AS "securityRevision",
       s.current_release AS "currentRelease", redirect.target::text AS redirect,
       COALESCE(state.ready, false) AS selection_ready,
       COALESCE(CASE WHEN pg_current_xact_id_if_assigned() IS NULL THEN s.current_revision END, (
         SELECT revision FROM semantic.revision WHERE (route, subject_id) = (s.route, s.subject_id)
         ORDER BY revision DESC LIMIT 1
       )) AS current_revision,
       home.epoch, privacy.position::text AS privacy_position,home.position::text AS source_position,
       CASE WHEN request_options.book_terms THEN semantic.search_agent_erased(s.route,s.subject_id) ELSE false END AS erased,
       book_definition.digest AS book_definition_digest, book_definition.head AS book_definition_head,
       book_access.observed_at AS book_access_at, book_access.live AS book_access_live
FROM unnest(:routes::integer[], :ids::uuid[]) AS wanted(route, id)
CROSS JOIN request_options
LEFT JOIN book_definition ON true
LEFT JOIN book_access ON true
CROSS JOIN LATERAL (
  SELECT epoch,position FROM core.partition WHERE partition_no = wanted.route / 16 AND write_state = 'active' LIMIT 1
) home
CROSS JOIN LATERAL (
  SELECT position FROM semantic.public_filter_privacy_head WHERE partition_no = wanted.route / 16 LIMIT 1
) privacy
CROSS JOIN LATERAL (
  SELECT route, subject_id, type, visibility, security_revision, current_release, current_revision
  FROM semantic.subject WHERE (route, subject_id) = (wanted.route, wanted.id) LIMIT 1
) s
LEFT JOIN LATERAL (
  SELECT ready FROM semantic.search_selection_state WHERE (route, subject_id) = (s.route, s.subject_id) LIMIT 1
) state ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect WHERE (route, subject_id) = (s.route, s.subject_id)
  ORDER BY sequence DESC LIMIT 1
) redirect ON true;

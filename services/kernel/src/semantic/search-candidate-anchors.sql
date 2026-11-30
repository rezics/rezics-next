WITH options AS MATERIALIZED (
  SELECT :include_terms::boolean AS terms, :require_release::boolean AS release,
         :properties::text[] AS properties, :term_limit::integer AS term_limit
), active_release AS (
  SELECT digest FROM semantic.definition_activation
  WHERE route=0 AND (SELECT terms AND release FROM options) ORDER BY head DESC LIMIT 1
)
SELECT wanted.route, wanted.id::text AS "requestedId",
       home.write_state AS "writeState", home.moved_to AS "movedTo", home.position::text AS position,
       subject.subject_id::text AS id, subject.type, subject.visibility,
       subject.security_revision::text AS "securityRevision", redirect.target::text AS redirect,
       COALESCE(state.ready, false) AS ready, (SELECT digest FROM active_release) AS digest, facts.terms,
       CASE WHEN options.terms AND subject.subject_id IS NOT NULL THEN EXISTS (
         SELECT 1 FROM unnest(options.properties) AS property(id)
         CROSS JOIN LATERAL (
           SELECT 1 FROM semantic.search_selected selected
           WHERE (selected.route, selected.subject_id, selected.property) = (wanted.route, wanted.id, property.id)
             AND selected.active AND selected.relation IS FALSE LIMIT 1
         ) selected
       ) ELSE false END AS "hasStatements"
FROM unnest(:routes::integer[], :subject_ids::uuid[]) WITH ORDINALITY AS wanted(route, id, ordinal)
CROSS JOIN options
LEFT JOIN LATERAL (
  SELECT write_state, moved_to, position FROM core.partition
  WHERE partition_no = (wanted.route >> 4) LIMIT 1
) home ON true
LEFT JOIN LATERAL (
  SELECT route, subject_id, type, visibility, security_revision
  FROM semantic.search_subject
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  LIMIT 1
) subject ON true
LEFT JOIN LATERAL (
  SELECT ready FROM semantic.search_selection_state
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  LIMIT 1
) state ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  ORDER BY sequence DESC LIMIT 1
) redirect ON true
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_array(term.kind, term.language, term.operation, term.body)
                   ORDER BY term.slot_id, term.log_seq) AS terms
  FROM (
    SELECT f.kind, f.language, f.operation, f.body, f.slot_id, f.log_seq
    FROM semantic.current_term_fact f
    WHERE options.terms AND subject.subject_id IS NOT NULL
      AND (f.route, f.subject_id) = (wanted.route, wanted.id) AND f.kind <> 'statement'
    ORDER BY f.slot_id, f.log_seq LIMIT (SELECT term_limit FROM options)
  ) term
) facts ON true
ORDER BY wanted.ordinal;

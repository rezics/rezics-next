-- Keep the two bounded streams separate. An overflowing term page never opens statement evaluation.
WITH inputs AS (
  SELECT :routes::integer[] AS routes, :subject_ids::uuid[] AS subjects, :properties::text[] AS properties,
         :property_limit::integer AS candidate_limit, :term_limit::integer AS term_limit
), wanted AS MATERIALIZED (
  SELECT route, id FROM inputs CROSS JOIN LATERAL unnest(routes, subjects) AS input(route, id)
),
terms AS MATERIALIZED (
  SELECT wanted.id, fact.*
  FROM wanted
  CROSS JOIN LATERAL (
    SELECT f.kind, f.language, f.operation, f.body, f.slot_id, f.log_seq
    FROM semantic.current_term_fact f
    WHERE (f.route, f.subject_id) = (wanted.route, wanted.id) AND f.kind <> 'statement'
    ORDER BY f.slot_id, f.log_seq LIMIT (SELECT term_limit FROM inputs)
  ) fact
), overflow AS MATERIALIZED (
  SELECT id FROM terms GROUP BY id HAVING count(*) >= (SELECT term_limit FROM inputs)
), eligible AS MATERIALIZED (
  SELECT wanted.* FROM wanted WHERE NOT EXISTS (SELECT FROM overflow)
), selection_scan AS MATERIALIZED (
  SELECT selected.*
  FROM eligible wanted
  CROSS JOIN LATERAL (
    SELECT head.*, count(*) OVER () AS candidate_count
    FROM (
      SELECT s.route, s.subject_id, s.slot_id, s.candidate_id, s.property, s.ordinal, s.rank, s.body, s.release,
             s.content_xid
      FROM inputs CROSS JOIN LATERAL unnest(properties) AS property(id)
      CROSS JOIN LATERAL (
        SELECT current.*
        FROM semantic.search_selected current
        WHERE (current.route, current.subject_id, current.property) = (wanted.route, wanted.id, property.id)
          AND current.active AND current.relation IS FALSE
        ORDER BY current.slot_id, current.candidate_id LIMIT (SELECT candidate_limit FROM inputs)
      ) s
    ) head
  ) selected
), selected_rows AS MATERIALIZED (
  SELECT * FROM selection_scan selected
  WHERE NOT EXISTS (
    SELECT 1 FROM semantic.hidden_candidate h
    WHERE (h.route, h.subject_id, h.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
    UNION ALL
    SELECT 1 FROM semantic.record_lifecycle l
    WHERE (l.route, l.subject_id, l.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
      AND l.state IN ('deleted', 'purging', 'purged')
    UNION ALL
    SELECT 1 FROM semantic.statement_disclosure d
    WHERE (d.route, d.subject_id, d.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
      AND (NOT d.disclosed OR EXISTS (
        SELECT 1 FROM semantic.retraction r
        WHERE (r.route, r.subject_id, r.candidate_id) = (d.route, d.subject_id, d.candidate_id)
      ))
  )
  OR selected.candidate_count >= (SELECT candidate_limit FROM inputs)
), provenance_needed AS (
  SELECT :with_provenance::boolean AND NOT EXISTS (
    SELECT FROM selected_rows WHERE candidate_count >= (SELECT candidate_limit FROM inputs)
  ) AS within_bound
), packet AS MATERIALIZED (
  SELECT 0 AS stream, id::text AS subject_id, kind, language, operation, body,
         NULL::integer AS route, slot_id::text AS slot_id, NULL::text AS candidate_id,
         NULL::text AS property, NULL::integer AS ordinal, NULL::text AS rank,
         NULL::text AS release, NULL::bigint AS candidate_count, NULL::jsonb AS candidate_source,
         id AS subject_order, slot_id AS slot_order, log_seq
  FROM terms
  UNION ALL
  SELECT 1, subject_id::text, NULL, NULL, NULL, body, route, slot_id::text, candidate_id::text,
         property, ordinal, rank, release, candidate_count,
         CASE WHEN (SELECT within_bound FROM provenance_needed) THEN (
           SELECT p.source FROM semantic.selected_candidate_provenance(route, subject_id, candidate_id, slot_id) p
         ) END, subject_id, slot_id, NULL
  FROM selected_rows
), content_basis AS MATERIALIZED (
  -- Exclude a caller that already holds a writer XID. Later writes in the
  -- same transaction could otherwise carry the opening row writer.
  SELECT CASE WHEN :book_content_basis::boolean AND pg_current_xact_id_if_assigned() IS NULL
    THEN semantic.book_candidate_content_basis(routes, subjects, properties, candidate_limit, (
      SELECT COALESCE(jsonb_agg(
        jsonb_build_array(route, subject_id, property, slot_id, candidate_id, content_xid::text)
        ORDER BY route, subject_id, property COLLATE "C", slot_id, candidate_id
      ), '[]'::jsonb) FROM selection_scan
    ))
  END AS book_content_basis
  FROM inputs
)
SELECT stream, subject_id, kind, language, operation, body, route, slot_id, candidate_id,
       property, ordinal, rank, release, candidate_count, candidate_source, content_basis.book_content_basis
FROM packet CROSS JOIN content_basis
ORDER BY stream, route, subject_order, property COLLATE "C", ordinal, slot_order, log_seq, candidate_id;

-- Keep the two bounded streams separate. An overflowing term page never opens statement evaluation.
-- A card opening carries exactly one eligible header per key, or refuses the whole stream.
-- Ordinary callers bind SQL NULL and retain the original two streams.
WITH opening AS MATERIALIZED (
  SELECT nullif(:card_headers::nullable(jsonb), 'null'::jsonb) AS headers
), wanted AS MATERIALIZED (
  SELECT route, id FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS input(route, id)
  WHERE (SELECT headers IS NULL OR jsonb_array_length(headers->'subjects') = cardinality(:subject_ids::uuid[]) FROM opening)
), limits AS (
  SELECT :property_limit::integer AS candidate_limit, :term_limit::integer AS term_limit
),
terms AS MATERIALIZED (
  SELECT wanted.id, fact.*
  FROM wanted
  CROSS JOIN LATERAL (
    SELECT f.kind, f.language, f.operation, f.body, f.slot_id, f.log_seq
    FROM semantic.current_term_fact f
    WHERE (f.route, f.subject_id) = (wanted.route, wanted.id) AND f.kind <> 'statement'
    ORDER BY f.slot_id, f.log_seq LIMIT (SELECT term_limit FROM limits)
  ) fact
), overflow AS MATERIALIZED (
  SELECT id FROM terms GROUP BY id HAVING count(*) >= (SELECT term_limit FROM limits)
), eligible AS MATERIALIZED (
  SELECT wanted.* FROM wanted WHERE NOT EXISTS (SELECT FROM overflow)
), selected_rows AS MATERIALIZED (
  SELECT selected.*
  FROM eligible wanted
  CROSS JOIN LATERAL (
    SELECT head.*, count(*) OVER () AS candidate_count
    FROM (
      SELECT s.route, s.subject_id, s.slot_id, s.candidate_id, s.property, s.ordinal, s.rank, s.body, s.release
      FROM unnest(:properties::text[]) AS property(id)
      CROSS JOIN LATERAL (
        SELECT current.*
        FROM semantic.search_selected current
        WHERE (current.route, current.subject_id, current.property) = (wanted.route, wanted.id, property.id)
          AND current.active AND current.relation IS FALSE
        ORDER BY current.slot_id, current.candidate_id LIMIT (SELECT candidate_limit FROM limits)
      ) s
      -- One sentinel over the whole holder also covers overflow spread across properties.
      LIMIT (SELECT candidate_limit FROM limits)
    ) head
  ) selected
  WHERE NOT EXISTS (
    SELECT 1 FROM semantic.hidden_candidate h
    WHERE (h.route, h.subject_id, h.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
    UNION ALL
    SELECT 1 FROM semantic.record_lifecycle l
    WHERE (l.route, l.subject_id, l.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
      AND l.state IN ('deleted', 'purging', 'purged')
    UNION ALL
    SELECT 1 FROM semantic.retraction r
    WHERE (r.route, r.subject_id, r.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
    UNION ALL
    SELECT 1 FROM semantic.statement_disclosure d
    WHERE (d.route, d.subject_id, d.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
      AND NOT d.disclosed
  )
  OR selected.candidate_count >= (SELECT candidate_limit FROM limits)
), provenance_needed AS (
  SELECT :with_provenance::boolean AND NOT EXISTS (
    SELECT FROM selected_rows WHERE candidate_count >= (SELECT candidate_limit FROM limits)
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
  UNION ALL
  -- The metadata row sorts first even when all content keys missed.
  SELECT -1, NULL, NULL, NULL, NULL, headers, NULL, NULL, NULL,
         NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
  FROM opening WHERE headers IS NOT NULL
), fingerprint AS MATERIALIZED (
  SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(packet) ORDER BY
    stream, route, subject_order, property COLLATE "C", ordinal, slot_order, log_seq, candidate_id
  )::text, 'UTF8')), 'hex') AS book_fingerprint
  FROM packet WHERE :book_fingerprint::boolean
)
SELECT stream, subject_id, kind, language, operation, body, route, slot_id, candidate_id,
       property, ordinal, rank, release, candidate_count, candidate_source, fingerprint.book_fingerprint
FROM packet CROSS JOIN fingerprint
ORDER BY stream, route, subject_order, property COLLATE "C", ordinal, slot_order, log_seq, candidate_id;

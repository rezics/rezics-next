WITH input AS NOT MATERIALIZED (SELECT :partition_no::integer AS partition_no)
SELECT r.*, COALESCE(c.after_slot, '00000000-0000-0000-0000-000000000000'::uuid)::text AS after_slot,
  COALESCE(c.after_candidate, '00000000-0000-0000-0000-000000000000'::uuid)::text AS after_candidate,
  CASE WHEN r.prove_absence AND r.property = 'schema:keywords' AND r.route / 16 = input.partition_no THEN NOT EXISTS (
    SELECT 1 FROM semantic.search_selected s
    WHERE s.route = r.route AND s.subject_id = r.subject_id AND s.property = r.property COLLATE "C"
      AND s.route >= input.partition_no * 16 AND s.route < (input.partition_no + 1) * 16
      AND s.active AND (s.body->'value'->>'content') COLLATE "C" = r.value COLLATE "C"
  ) ELSE false END AS book_keyword_absent
FROM jsonb_to_recordset(:requests::jsonb) AS r(
  route integer, subject_id uuid, property text, value text, revision integer, prove_absence boolean
)
CROSS JOIN input
LEFT JOIN semantic.search_relation_probe c ON c.route = r.route AND c.subject_id = r.subject_id
  AND c.property = r.property COLLATE "C" AND c.value = r.value COLLATE "C" AND c.revision = r.revision;

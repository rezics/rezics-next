-- A null fixed partition keeps each request on the home encoded in its route.
WITH input AS NOT MATERIALIZED (SELECT :partition_no::nullable(integer) AS fixed_partition)
SELECT r.*, COALESCE(c.after_slot, '00000000-0000-0000-0000-000000000000'::uuid)::text AS after_slot,
  COALESCE(c.after_candidate, '00000000-0000-0000-0000-000000000000'::uuid)::text AS after_candidate,
  (r.prove_absence IS TRUE AND r.property IN ('schema:keywords','schema:genre') AND r.route / 16 = home.partition_no
    AND last.slot_id IS NULL) AS book_topic_absent,
  COALESCE((last.slot_id, last.candidate_id) <= (c.after_slot, c.after_candidate), false) AS at_end
FROM jsonb_to_recordset(:requests::jsonb) AS r(
  route integer, subject_id uuid, property text, value text, revision integer, prove_absence boolean
)
CROSS JOIN input
CROSS JOIN LATERAL (SELECT coalesce(input.fixed_partition, r.route / 16) AS partition_no) home
LEFT JOIN semantic.search_relation_probe c ON c.route = r.route AND c.subject_id = r.subject_id
  AND c.property = r.property COLLATE "C" AND c.value = r.value COLLATE "C" AND c.revision = r.revision
LEFT JOIN LATERAL (
  SELECT s.slot_id, s.candidate_id FROM semantic.search_selected s
  -- A retained cursor belongs to the physical tuple, independent of the qualifier being checked.
  -- Only the explicit Book request above can use this point to certify an absence.
  WHERE (c.after_slot IS NOT NULL OR (r.prove_absence AND r.property IN ('schema:keywords','schema:genre')))
    AND r.route / 16 = home.partition_no
    AND s.route = r.route AND s.subject_id = r.subject_id AND s.property = r.property COLLATE "C"
    AND s.route >= home.partition_no * 16 AND s.route < (home.partition_no + 1) * 16
    AND s.active AND (s.body->'value'->>'content') COLLATE "C" = r.value COLLATE "C"
  ORDER BY s.slot_id DESC, s.candidate_id DESC LIMIT 1
) last ON true;

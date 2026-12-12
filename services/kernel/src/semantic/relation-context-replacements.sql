-- When the changed candidate is absent from the unfiltered Global display,
-- only an explicit local replacement can gain or lose that candidate.
-- Seek the next Context, skipping all older heads on the previous Context.
WITH RECURSIVE address AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id,
         :slot_id::uuid AS slot_id, :candidate_id::uuid AS candidate_id
), edited AS (
  (SELECT a.context_id FROM address s
   JOIN semantic.adoption a USING (route, subject_id, slot_id)
   ORDER BY a.context_id LIMIT 1)
  UNION ALL
  SELECT next_context.context_id
  FROM edited previous CROSS JOIN address s
  CROSS JOIN LATERAL (
    SELECT a.context_id FROM semantic.adoption a
    WHERE (a.route, a.subject_id, a.slot_id) = (s.route, s.subject_id, s.slot_id)
      AND a.context_id > previous.context_id
    ORDER BY a.context_id LIMIT 1
  ) next_context
)
SELECT registered.context_id::text AS context_id
FROM edited e CROSS JOIN address s
CROSS JOIN LATERAL (
  SELECT r.context_id FROM semantic.relation_context_slot r
  WHERE (r.route, r.subject_id, r.slot_id, r.context_id) = (s.route, s.subject_id, s.slot_id, e.context_id)
  LIMIT 1
) registered
CROSS JOIN LATERAL (
  SELECT a.mode, a.selection FROM semantic.adoption a
  WHERE (a.route, a.subject_id, a.slot_id, a.context_id) = (s.route, s.subject_id, s.slot_id, registered.context_id)
  ORDER BY a.head DESC LIMIT 1
) current_head
WHERE current_head.mode = 'replace' AND EXISTS (
  SELECT FROM jsonb_to_recordset(current_head.selection) AS selected(candidate uuid)
  WHERE selected.candidate = s.candidate_id
)
ORDER BY registered.context_id::text;

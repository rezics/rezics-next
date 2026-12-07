SELECT candidate_id::text, statement
FROM semantic.candidate
WHERE (route, subject_id, slot_id) = (:route::integer, :subject_id::uuid, :slot_id::uuid)
  AND candidate_id = ANY(:candidates::uuid[]) AND relation AND NOT erasure_private;

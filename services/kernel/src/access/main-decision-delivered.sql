UPDATE access.main_authority_decision SET pending_actor = NULL
WHERE partition_no = :partition_no AND attempt_id = :attempt_id AND binding = :binding
  AND outcome = 'commit' AND pending_actor IS NOT NULL;

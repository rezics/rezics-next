DELETE FROM access.main_authority_delivery
WHERE partition_no = :partition_no AND attempt_id = :attempt_id AND binding = :binding
  AND installation = :installation::uuid;

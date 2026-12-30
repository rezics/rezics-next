SELECT binding, outcome
FROM access.main_authority_decision
WHERE partition_no = :partition_no AND attempt_id = :attempt_id LIMIT 1;

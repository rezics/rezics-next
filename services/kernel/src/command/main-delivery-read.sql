-- unbound: one forward seek through unacknowledged installations only.
SELECT partition_no AS partition, attempt_id AS "attemptId", binding, installation::text AS installation
FROM access.main_authority_delivery
WHERE (partition_no, attempt_id) > (:partition_no::integer, :attempt_id::uuid)
  AND (partition_no, attempt_id) <= (:last_partition::integer, :last_attempt::uuid)
ORDER BY partition_no, attempt_id LIMIT 1;

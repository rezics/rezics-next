-- unbound: reverse primary-key seek. A continuous new tail cannot extend this sweep.
SELECT partition_no, attempt_id
FROM access.main_authority_delivery
ORDER BY partition_no DESC, attempt_id DESC LIMIT 1;

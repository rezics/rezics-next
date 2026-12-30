UPDATE access.main_erasure_receiving
SET singleton = true
WHERE partition_no = :partition_no::integer AND NOT singleton;

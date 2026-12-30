SELECT singleton FROM access.main_erasure_receiving
WHERE partition_no = :partition_no::integer AND singleton LIMIT 1;

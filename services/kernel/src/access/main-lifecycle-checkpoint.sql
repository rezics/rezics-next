SELECT p.write_state AS "writeState", p.epoch AS "homeEpoch",
       coalesce(c.source_epoch, 0) AS "sourceEpoch", coalesce(c.revision, 0)::text AS revision
FROM core.partition p LEFT JOIN access.main_lifecycle_checkpoint c ON c.partition_no = :partition_no::integer
WHERE p.partition_no = :partition_no::integer
LIMIT 1;

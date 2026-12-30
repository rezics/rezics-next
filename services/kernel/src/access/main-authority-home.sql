-- unbound: one exact partition, held locally through the authority decision.
SELECT write_state AS "writeState"
FROM core.partition WHERE partition_no = :partition_no
LIMIT 1 FOR SHARE NOWAIT;

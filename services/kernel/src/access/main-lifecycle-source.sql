SELECT p.epoch, p.write_state AS "writeState"
FROM core.partition p JOIN access.account_discovery_population d USING (partition_no)
WHERE p.partition_no = :partition_no::integer
LIMIT 1;

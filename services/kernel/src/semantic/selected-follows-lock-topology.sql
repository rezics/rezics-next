SELECT generation::text AS generation
FROM core.partition_coverage
WHERE singleton = true
FOR SHARE;

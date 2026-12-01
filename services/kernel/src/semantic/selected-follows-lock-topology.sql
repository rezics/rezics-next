SELECT generation::text AS generation
FROM core.partition_coverage
WHERE singleton AND ready
FOR SHARE;

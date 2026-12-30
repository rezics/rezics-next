SELECT generation FROM core.partition_coverage WHERE singleton AND ready LIMIT 1 FOR SHARE;

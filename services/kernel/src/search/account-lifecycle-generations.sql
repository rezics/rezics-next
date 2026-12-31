SELECT g.generation::text AS generation
FROM search.discovery_generation g
WHERE g.partition_no = 0 AND g.prefix = :prefix::text AND g.state <> 'retired'
ORDER BY g.partition_no, g.prefix, g.generation
LIMIT 4 FOR SHARE OF g;

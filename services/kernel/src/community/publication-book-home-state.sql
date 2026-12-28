SELECT a.generation, p.epoch, p.position::text AS position
FROM core.partition p
JOIN core.publication_authority_epoch a ON a.home_no = p.partition_no
WHERE p.partition_no = :home::integer AND p.write_state = 'active'
LIMIT 1;

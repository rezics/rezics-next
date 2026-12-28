-- Pause admission when any owner moves. Account and entry rows must be locked
-- on the same writable node as the Global Context spending counters.
SELECT 1
FROM core.partition_coverage topology
JOIN core.partition sponsor ON sponsor.partition_no=:sponsor::integer
JOIN core.partition author ON author.partition_no=:author::integer
JOIN core.partition version ON version.partition_no=:version::integer
WHERE topology.singleton
  AND topology.generation=(SELECT generation FROM core.partition_coverage WHERE singleton)
  AND sponsor.node COLLATE "C"=author.node COLLATE "C"
  AND sponsor.node COLLATE "C"=version.node COLLATE "C"
  AND sponsor.write_state='active' AND sponsor.moved_to IS NULL
  AND author.write_state='active' AND author.moved_to IS NULL
  AND version.write_state='active' AND version.moved_to IS NULL
FOR SHARE OF topology;

-- Partition moves must wait for the foreign account or opening lock.
SELECT 1
FROM core.partition_coverage topology
JOIN core.partition editor ON editor.partition_no = :editor_partition::integer
JOIN core.partition book ON book.partition_no = :book_partition::integer
WHERE topology.singleton AND editor.node COLLATE "C" = book.node COLLATE "C"
  AND editor.write_state = 'active' AND editor.moved_to IS NULL
  AND book.write_state = 'active' AND book.moved_to IS NULL
FOR SHARE OF topology;

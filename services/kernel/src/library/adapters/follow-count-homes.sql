SELECT partition_no FROM library.follow_count_partition
WHERE partition_no > :after::integer
ORDER BY partition_no LIMIT :size::integer;

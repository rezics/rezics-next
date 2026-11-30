-- Only a retained deletion can have work at this cutoff. Bind its current owner
-- in this same snapshot before reading any episode; a fenced owner remains pending.
SELECT due.partition_no AS "partitionNo", p.write_state AS "writeState"
FROM (
  SELECT partition_no FROM library.collection
  WHERE partition_no >= :partition_no::integer AND state='deleted' AND purge_after IS NOT NULL
  ORDER BY partition_no,purge_after,route,collection_id LIMIT 1
) due
LEFT JOIN core.partition p ON p.partition_no=due.partition_no;

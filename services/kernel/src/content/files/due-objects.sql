WITH due AS MATERIALIZED (
  SELECT id,route,due FROM content.file_object WHERE due<=statement_timestamp()
  ORDER BY due,id LIMIT 64
)
SELECT due.id,due.route,(p.write_state='active' AND p.moved_to IS NULL) AS active
FROM due LEFT JOIN core.partition p ON p.partition_no=(due.route >> 4)
ORDER BY due.due,due.id;

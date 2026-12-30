WITH candidates AS MATERIALIZED (
  SELECT id,route FROM content.drive_version
  WHERE state IN ('staged','removing') AND due<=:at::text::timestamptz
  ORDER BY due,id LIMIT 32
)
SELECT c.id,c.route FROM candidates c
JOIN core.partition p ON p.partition_no=(c.route >> 4) WHERE p.write_state='active' AND p.moved_to IS NULL;

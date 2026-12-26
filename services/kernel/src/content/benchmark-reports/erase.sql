DELETE FROM content.benchmark_report WHERE id IN (
  SELECT id FROM content.benchmark_report WHERE route=:route AND owner_id=:account
  ORDER BY id LIMIT :size::integer
);

WITH finished AS (
  DELETE FROM search.trending_withdrawal
  WHERE source_id=:source_id::uuid AND attempt=:attempt::uuid AND :complete::boolean
)
UPDATE search.trending_withdrawal SET due_at=clock_timestamp(),attempt=NULL
WHERE source_id=:source_id::uuid AND attempt=:attempt::uuid AND NOT :complete::boolean;

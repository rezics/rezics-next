-- Reserve one delivery. The producer still has to claim this revision before advancing.
WITH due AS MATERIALIZED (
  SELECT partition_no,prefix,scope_id FROM search.scope_preparation
  WHERE partition_no=0 AND prefix=:prefix::text AND state='capture'
    AND GREATEST(due_at,lease_until)<=:now::bigint
  ORDER BY GREATEST(due_at,lease_until),scope_id LIMIT 1 FOR UPDATE SKIP LOCKED
), dispatched AS (
  UPDATE search.scope_preparation p SET revision=p.revision+1,due_at=:now::bigint+30000
  FROM due d WHERE (p.partition_no,p.prefix,p.scope_id)=(d.partition_no,d.prefix,d.scope_id)
  RETURNING p.scope_id,p.revision::text
)
SELECT * FROM dispatched LIMIT 1;

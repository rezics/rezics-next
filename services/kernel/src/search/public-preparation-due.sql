WITH due AS MATERIALIZED (
  SELECT partition_no,id FROM search.public_preparation
  WHERE partition_no=0 AND prefix=:prefix::text AND kind IN ('population','repair')
    AND GREATEST(due_at,lease_until)<=:now::bigint
  ORDER BY GREATEST(due_at,lease_until),id LIMIT 1 FOR UPDATE SKIP LOCKED
)
UPDATE search.public_preparation p SET lease_until=:lease::bigint,revision=p.revision+1
FROM due d WHERE (p.partition_no,p.id)=(d.partition_no,d.id)
RETURNING p.id,p.revision::text,p.locator,p.expires_at::text;

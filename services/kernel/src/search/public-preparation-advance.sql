WITH advanced AS (
  UPDATE search.public_preparation
  SET locator=:locator::jsonb,revision=revision+1,lease_until=0,due_at=:due_at::bigint
  WHERE partition_no=0 AND prefix=:prefix::text AND id=:id::uuid AND revision=:revision::bigint
  RETURNING revision::text
)
SELECT revision FROM advanced LIMIT 1;

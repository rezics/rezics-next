UPDATE search.public_preparation SET lease_until=:lease::bigint,revision=revision+1
WHERE partition_no=0 AND prefix=:prefix::text AND id=:id::uuid AND revision=:revision::bigint
  AND kind IN ('population','repair') AND lease_until<=:now::bigint AND due_at<=:now::bigint
RETURNING id,revision::text,locator,expires_at::text;

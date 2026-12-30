UPDATE footprint.entry SET deletion_id=gen_random_uuid()
WHERE route=:route::integer AND account_id=:account::uuid AND id=:id::uuid AND revision=:revision::integer
  AND deletion_id IS NULL
RETURNING deletion_id;

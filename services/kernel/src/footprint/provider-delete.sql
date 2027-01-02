UPDATE footprint.provider_total SET deletion_id=gen_random_uuid()
WHERE route=:route::integer AND account_id=:account::uuid AND id=:id::uuid AND deletion_id IS NULL
  AND observed_at=:observed::timestamptz
RETURNING deletion_id;

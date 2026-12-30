UPDATE content.favorite
SET deleted_at = :deleted_at::timestamptz, audience = 'private'
WHERE route = :route::integer AND account_id = :account_id::uuid AND favorite_id = :favorite_id::uuid
  AND deleted_at IS NULL;

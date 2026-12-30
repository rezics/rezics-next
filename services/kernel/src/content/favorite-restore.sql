UPDATE content.favorite
SET deleted_at = NULL, audience = 'private', updated_at = GREATEST(updated_at, clock_timestamp())
WHERE route = :route::integer AND account_id = :account_id::uuid AND favorite_id = :favorite_id::uuid
  AND deleted_at IS NOT NULL;

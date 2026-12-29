WITH saved AS (
  INSERT INTO library.resource AS existing (route, account_id, resource_id, revision, draft)
  VALUES (:route::integer, :account_id::uuid, :id::uuid, :expected::text::bigint + 1, :draft::nullable(jsonb))
  ON CONFLICT (route, account_id, resource_id) DO UPDATE
    SET revision = EXCLUDED.revision, draft = EXCLUDED.draft
    WHERE existing.revision = :expected::text::bigint AND existing.draft IS NOT NULL
  RETURNING revision
)
SELECT revision::text AS revision FROM saved LIMIT 1;

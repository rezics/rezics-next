INSERT INTO access.external_identity AS existing(route, provider, account_id, version, source_id, linked_at)
SELECT :route::integer, :provider::text, :account_id::uuid, :version::uuid, :source_id::uuid, :at::timestamptz
WHERE :previous::nullable(uuid) IS NULL OR EXISTS (
  SELECT 1 FROM access.external_identity
  WHERE route=:route::integer AND provider=:provider::text AND account_id=:account_id::uuid
    AND version=:previous::nullable(uuid) AND source_id IS NULL
)
ON CONFLICT (route, account_id, provider) DO UPDATE SET
  version=EXCLUDED.version, source_id=EXCLUDED.source_id, linked_at=EXCLUDED.linked_at
WHERE existing.version=:previous::nullable(uuid) AND existing.source_id IS NULL
RETURNING version;

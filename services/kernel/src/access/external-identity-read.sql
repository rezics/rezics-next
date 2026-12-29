SELECT version, source_id, linked_at::text AS linked_at
FROM access.external_identity
WHERE route=:route::integer AND account_id=:account_id::uuid AND provider=:provider::text;

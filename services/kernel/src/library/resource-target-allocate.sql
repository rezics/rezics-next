-- An existing key, even one removed years ago, cannot be assigned to another target.
-- The caller rolls back the entire command unless every requested key was inserted.
INSERT INTO library.resource_target (route, account_id, resource_id, target_id, repository_id)
SELECT :route::integer, :account_id::uuid, :id::uuid, t.target_id, t.repository_id
FROM jsonb_to_recordset(:targets::jsonb) AS t(target_id uuid, repository_id uuid)
LEFT JOIN LATERAL (
  SELECT r.resource_id FROM library.resource r
  WHERE r.route = :route::integer AND r.account_id = :account_id::uuid
    AND r.resource_id = t.repository_id AND r.draft ->> 'kind' = 'repository'
  LIMIT 1
) repo ON true
WHERE t.repository_id IS NULL OR repo.resource_id <> :id::uuid
ON CONFLICT DO NOTHING
RETURNING target_id;

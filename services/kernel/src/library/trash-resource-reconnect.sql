-- Restore only the originally allocated targets. Each required repository must be live in this scope.
UPDATE library.resource_target AS target
SET repository_id=original.repository_id
FROM jsonb_to_recordset(:targets::jsonb) AS original(target_id uuid, repository_id uuid)
WHERE target.route=:route::integer AND target.account_id=:account_id::uuid
  AND target.resource_id=:id::uuid AND target.target_id=original.target_id AND target.repository_id IS NULL
  AND (original.repository_id IS NULL OR (original.repository_id<>target.resource_id AND EXISTS (
    SELECT 1 FROM library.resource repo
    WHERE repo.route=target.route AND repo.account_id=target.account_id
      AND repo.resource_id=original.repository_id AND repo.draft->>'kind'='repository'
  )))
RETURNING target.target_id;

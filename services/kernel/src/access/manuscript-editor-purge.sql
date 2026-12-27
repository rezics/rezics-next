-- Content invokes this with the locked terminal opening. Its creator may
-- already have been cleared by native account erasure.
WITH selected AS MATERIALIZED (
  SELECT g.route, g.erasure_key
  FROM access.resource_initialization i
  JOIN access.resource_role_grant g USING (route, resource_id)
  WHERE i.route = :route::integer AND i.resource_id = :resource_id::uuid
    AND i.resource_type = 'content.manuscript'
    AND (i.creator_id = :owner_id::uuid OR (
      i.creator_id IS NULL AND :terminal::boolean AND EXISTS (
        SELECT 1 FROM access.erasure e WHERE e.route = i.route AND e.account_id = :owner_id::uuid
      )
    ))
    AND g.grant_role IN ('content.manuscript.title_editor', 'content.manuscript.order_editor')
  ORDER BY g.erasure_key LIMIT 3
)
DELETE FROM access.resource_role_grant g USING selected s
WHERE g.route = s.route AND g.erasure_key = s.erasure_key
RETURNING g.grant_role;

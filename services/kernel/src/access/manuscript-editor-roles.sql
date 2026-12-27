-- Manuscripts have one original author and at most one editor per scope.
-- The fourth row exposes overflow even if all three expected roles are present.
-- Bound raw keys before interpreting them. The native frontier version changes
-- synchronously even when the directory has not yet processed a new grant's start.
SELECT i.creator_id, f.version::text AS version, g.subject_kind, g.subject_id, g.subject_role, g.grant_role,
       g.valid::text AS validity, g.valid @> :at::timestamptz AS active, g.erasure_key::text AS interval_key
FROM access.resource_role_grant g
JOIN access.resource_initialization i USING (route, resource_id)
JOIN access.current_resource_role_frontier f USING (route, resource_id)
WHERE g.route = :route::integer AND g.resource_id = :resource_id::uuid AND i.resource_type = 'content.manuscript'
ORDER BY g.erasure_key LIMIT 4;

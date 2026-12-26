-- Serialize with all native role writers, including account cleanup.
SELECT f.version::text AS version
FROM access.current_resource_role_frontier f
WHERE f.route = :route::integer AND f.resource_id = :resource_id::uuid
LIMIT 1 FOR UPDATE;

-- Notebook roles have no standing or owner rows. Revocation removes the grant.
-- Probe installed roles directly, even before a recipient can use a grant.
SELECT NOT EXISTS (
  SELECT 1 FROM access.resource_role_grant
  WHERE resource_id = :resource_id::uuid AND route = :route::integer
) AS unshared;

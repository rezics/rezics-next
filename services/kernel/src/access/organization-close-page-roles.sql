-- The close checkpoint was locked first. Capture both former and current
-- owners before the same bounded interval is consumed by the page.
SELECT member_account_id AS "accountId", role
FROM access.organization_member
WHERE route = :route::integer AND organization_id = :organization_id::uuid
  AND row_key > COALESCE(:after::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid)
ORDER BY row_key
LIMIT :page_size::integer
FOR UPDATE;

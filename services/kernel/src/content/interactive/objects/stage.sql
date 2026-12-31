-- The active account lock also fences unconfirmed attempts during terminal
-- erasure. The caller has locked the package and checked its next slot.
WITH owner AS (
  SELECT account_id FROM access.account
  WHERE route=:owner_route::integer AND account_id=:owner::uuid AND state='active' AND NOT authn_fenced
  FOR SHARE
)
INSERT INTO content.interactive_object
  (route,object_id,package_version_id,owner_id,part_index,byte_count,sha256,due)
SELECT :route::integer,:object_id::uuid,:id::uuid,account_id,
       :part_index::integer,:byte_count::integer,:sha256::text,statement_timestamp()+interval '10 minutes'
FROM owner RETURNING object_id;

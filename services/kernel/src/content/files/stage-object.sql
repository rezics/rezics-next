WITH owner AS (
  SELECT account_id FROM access.account
  WHERE route=:route::integer AND account_id=:owner::uuid AND state='active' AND NOT authn_fenced
  FOR SHARE
)
INSERT INTO content.file_object(id,route,owner_id,sha256,size_bytes,state,due)
SELECT :id::uuid,:route,account_id,:sha256::text,:size::integer,'staged',statement_timestamp()+interval '10 minutes'
FROM owner RETURNING id;

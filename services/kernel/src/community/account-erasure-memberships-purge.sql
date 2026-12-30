WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :realm_id::uuid AS realm_id, :account_id::uuid AS account_id
), authority AS MATERIALIZED (
  SELECT input.*, set_config('community.member_erasure_account', input.account_id::text, true)
  FROM input
), intervals AS (
  DELETE FROM community.realm_member m WHERE m.ctid = ANY (ARRAY (
    SELECT m.ctid FROM community.realm_member m JOIN authority i USING (route,realm_id,account_id)
    LIMIT 50 FOR UPDATE OF m
  ))
), proofs AS (
  DELETE FROM community.realm_membership_proof p WHERE p.ctid = ANY (ARRAY (
    SELECT p.ctid FROM community.realm_membership_proof p JOIN authority i USING (route,realm_id,account_id)
    LIMIT 50 FOR UPDATE OF p
  ))
)
DELETE FROM community.realm_member_terminal t WHERE t.ctid = ANY (ARRAY (
  SELECT t.ctid FROM community.realm_member_terminal t JOIN authority i USING (route,realm_id,account_id)
  LIMIT 50 FOR UPDATE OF t
));

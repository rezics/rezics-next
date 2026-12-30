WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :realm_id::uuid AS realm_id, :account_id::uuid AS account_id
)
SELECT EXISTS (SELECT FROM community.realm_member JOIN input USING(route,realm_id,account_id))
  OR EXISTS (SELECT FROM community.realm_member_terminal JOIN input USING(route,realm_id,account_id))
  OR EXISTS (SELECT FROM community.realm_membership_proof JOIN input USING(route,realm_id,account_id)) AS remaining;

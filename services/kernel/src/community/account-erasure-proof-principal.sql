-- The immutable proof trigger requires the entire original committed response
-- before detaching its foreign principal. The member and generation never change.
UPDATE community.realm_membership_proof
SET principal_id = NULL, command_key = NULL
WHERE route = :owner_route::integer AND realm_id = :owner_id::uuid AND account_id = :related::uuid
  AND generation_id = :key::uuid AND principal_id = :account_id::uuid AND account_id <> principal_id
RETURNING generation_id;

UPDATE community.party_locator SET retained = true
WHERE route = :route::integer AND account_id = :account_id::uuid AND kind = 'ban_actor'
  AND owner_route = :owner_route::integer AND owner_id = :owner_id::uuid AND key = :key::text
  AND due_at = :due_at::timestamptz AND due_at = :expiry::timestamptz
RETURNING due_at;

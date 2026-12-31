SELECT due_at::text AS due_at FROM community.party_locator p
WHERE route = :route::integer AND account_id = :account_id::uuid AND kind = 'ban_actor'
ORDER BY p.due_at, p.owner_route, p.owner_id, p.key LIMIT 1;

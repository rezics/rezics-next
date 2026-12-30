UPDATE community.account_erasure_progress SET community_found = true
WHERE route = :route::integer AND account_id = :account_id::uuid AND NOT community_found AND phase <> 'complete';

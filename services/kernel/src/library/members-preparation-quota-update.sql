UPDATE library.members_preparation_owner
SET live_count = :live_count::integer
WHERE route = :route::integer AND owner_account_id = :owner_account_id::uuid;

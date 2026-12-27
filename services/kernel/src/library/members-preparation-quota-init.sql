INSERT INTO library.members_preparation_owner (route, owner_account_id)
VALUES (:route::integer, :owner_account_id::uuid)
ON CONFLICT DO NOTHING;

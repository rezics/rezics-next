INSERT INTO library.private_withdrawal(route, account_id, deletion_id, payload)
VALUES (:route::integer, :account_id::uuid, :deletion_id::uuid, :payload::jsonb);

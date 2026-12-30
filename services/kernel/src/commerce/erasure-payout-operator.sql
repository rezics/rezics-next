-- Only the acting identities are newly introduced by mark_paid. The creator
-- is already bound by the statement and can be deleted when payment arrives.
INSERT INTO commerce.erasure_role (account_id, account_route, partition_no, source, locator)
VALUES (:account_id::uuid, :account_route::integer, :home::integer, 'payout_operator',
        jsonb_build_array(:statement_id::uuid, :transaction_id::uuid));

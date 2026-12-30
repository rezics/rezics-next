-- Only a newly installed Main tombstone creates work. Registration expiry,
-- historical omission and notification replay never reopen a completed transfer.
INSERT INTO access.main_auth_closure_retry (route, account_id) VALUES (:route::integer, :account_id::uuid);

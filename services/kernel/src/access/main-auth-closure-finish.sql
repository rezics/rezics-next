-- Retire only this attempt, in the same transaction as the local seal.
DELETE FROM access.main_auth_closure_retry
WHERE route = :route::integer AND account_id = :account_id::uuid AND token = :token::uuid;

-- Keep the revision after delivery so an older reply cannot undo a late copy.
UPDATE access.main_erasure_dispatch SET next_attempt = NULL
WHERE route = :route::integer AND account_id = :account_id::uuid AND token = :token::uuid;

-- Keep the revision after delivery so an older reply cannot undo a late copy.
UPDATE access.main_erasure_dispatch
SET next_attempt = NULL, accepted_revision = CASE WHEN :late_items::boolean THEN accepted_revision ELSE revision END
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND token = :token::uuid AND revision = :revision::bigint;

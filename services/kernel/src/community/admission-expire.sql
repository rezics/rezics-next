-- A ban or independent membership supersedes a live request or invitation.
-- Lifting the ban or leaving later cannot reactivate this episode.
UPDATE community.realm_admission
SET state = 'expired', message = '', decided_at = GREATEST(created_at, decided_at, :at::timestamptz),
    operation_id = CASE WHEN kind = 'invitation' THEN operation_id END
WHERE route = :route::integer AND realm_id = :realm_id::uuid AND account_id = :account_id::uuid
  AND state IN ('pending', 'approved', 'accepted') AND published_at IS NULL;

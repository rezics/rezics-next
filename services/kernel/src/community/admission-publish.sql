WITH published AS (
  UPDATE community.realm_admission
  SET published_at = :at::timestamptz
  WHERE route = :route::integer AND realm_id = :realm_id::uuid AND account_id = :account_id::uuid
    AND admission_epoch = :epoch::text::bigint AND admission_id = :id::uuid AND operation_id = :operation_id::uuid
    AND published_at IS NULL AND decided_at <= :at::timestamptz
    AND ((kind = 'request' AND state = 'approved' AND :policy::text = 'approval_required')
      OR (kind = 'invitation' AND state = 'accepted' AND :policy::text IN ('approval_required','invite_only')))
  RETURNING admission_id
)
SELECT admission_id FROM published LIMIT 1;

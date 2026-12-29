-- A reviewer must act on the exact pending entry, even after a namesake reapplies.
WITH decided AS (
  UPDATE community.realm_admission
  SET state = :state::text, decided_at = :at::timestamptz,
      operation_id = COALESCE(:operation_id::nullable(uuid), operation_id), message = ''
  WHERE route = :route::integer AND realm_id = :realm_id::uuid AND account_id = :account_id::uuid
    AND admission_epoch = :epoch::text::bigint AND admission_id = :id::uuid
    AND kind = :kind::text AND state = 'pending' AND created_at <= :at::timestamptz AND expires_at > :at::timestamptz
  RETURNING admission_id
)
SELECT admission_id FROM decided LIMIT 1;

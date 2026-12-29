-- The preparation read cannot publish. The publication transaction repeats this
-- identity and state check under the Realm lock and consumes it exactly once.
SELECT true AS eligible
FROM community.realm_admission a
JOIN community.realm h ON h.route = a.route AND h.realm_id = a.realm_id
WHERE a.route = :route::integer AND a.realm_id = :realm_id::uuid AND a.account_id = :account_id::uuid
  AND a.admission_id = :id::uuid AND a.operation_id = :operation_id::uuid
  AND h.state = 'active' AND h.ownership_state = 'owned' AND a.admission_epoch = h.admission_epoch
  AND a.decided_at <= :at::timestamptz
  AND ((a.kind = 'request' AND a.state = 'approved' AND h.join_policy = 'approval_required')
    OR (a.kind = 'invitation' AND a.state = 'accepted' AND h.join_policy IN ('approval_required','invite_only')))
LIMIT 1;

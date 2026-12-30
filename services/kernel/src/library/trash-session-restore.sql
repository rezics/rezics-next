-- Retirement records the precise previous state on the same immutable change number.
-- Reuse this session and its existing measures, sparse membership, journal and profile pin.
UPDATE library.progress_session s SET
  state=c.intent->>'previousState', completed_at=(c.intent->>'previousCompletedAt')::timestamptz,
  last_changed_at=greatest(s.last_changed_at, :time::timestamptz),
  revision=s.revision+1, transaction_id=:transaction_id::uuid
FROM library.progress_change c
WHERE s.route=:route::integer AND s.account_id=:account_id::uuid AND s.session_id=:session_id::uuid
  AND s.state='retired' AND s.transaction_id=:deletion_id::uuid AND s.revision<2147483647
  AND c.route=s.route AND c.session_id=s.session_id AND c.change_no=s.revision
  AND c.transaction_id=s.transaction_id AND c.intent->>'lifecycle'='retire'
  AND c.intent->>'previousState' IN ('completed','abandoned','active')
RETURNING s.revision;

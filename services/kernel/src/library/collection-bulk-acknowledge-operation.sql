-- The target transition and this wake share the operation lock. A late ACK can
-- arrive behind the live expiry cursor while other targets remain unresolved.
UPDATE library.bulk_operation SET
  awaiting_history=false,
  acknowledgement_revision=acknowledgement_revision+1,
  phase=CASE WHEN EXISTS (
    SELECT FROM library.bulk_target
    WHERE route=:route::integer AND operation_id=:operation_id::uuid AND account_id=:account_id::uuid
      AND state IN ('pending','reconciling')
  ) THEN phase ELSE 'completed' END
WHERE route=:route::integer AND operation_id=:operation_id::uuid AND account_id=:account_id::uuid;

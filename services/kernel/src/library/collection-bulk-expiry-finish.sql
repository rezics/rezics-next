-- A late acknowledgement behind this page requires a fresh pass. Keep the
-- account-erasure path independent of this live scheduling decision.
WITH pending AS MATERIALIZED (
  SELECT EXISTS (SELECT FROM library.bulk_target
    WHERE route=:route::integer AND operation_id=:operation_id::uuid) AS remaining,
    EXISTS (SELECT FROM library.bulk_target
      WHERE route=:route::integer AND operation_id=:operation_id::uuid
        AND account_id=:account_id::uuid AND ordinal>:last_ordinal::bigint) AS more
), held AS (
  UPDATE library.bulk_operation o SET awaiting_history=true FROM pending
  WHERE o.route=:route::integer AND o.operation_id=:operation_id::uuid AND o.account_id=:account_id::uuid
    AND NOT o.awaiting_history AND pending.remaining AND NOT pending.more
    AND o.acknowledgement_revision=:revision::bigint
  RETURNING o.operation_id
), retired AS (
  DELETE FROM library.bulk_operation o USING pending
  WHERE o.route=:route::integer AND o.operation_id=:operation_id::uuid AND o.account_id=:account_id::uuid
    AND NOT pending.remaining
  RETURNING o.operation_id
)
SELECT more,EXISTS (SELECT FROM held) AS held,EXISTS (SELECT FROM retired) AS removed FROM pending LIMIT 1;

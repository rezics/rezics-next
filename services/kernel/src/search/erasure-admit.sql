-- The relay commits both transfers with the original consumer receipts.
-- A duplicate cannot reset a delayed turn, an in-flight claim or a finished ACK.
WITH original AS MATERIALIZED (
  SELECT e.account_id,e.version,e.at
  FROM access.erasure e
  JOIN access.account a USING(route,account_id)
  JOIN core.outbox o ON o.partition_no=:home::integer AND o.position=:position::bigint
    AND o.event_seq=:sequence::integer AND o.epoch=:epoch::integer AND o.id=:event_id::uuid
  JOIN access.lifecycle_fence_receipt f ON f.route=e.route AND f.account_id=e.account_id
    AND f.receipt_id=(o.data->>'receiptId')::uuid AND f.kind='tombstone'
    AND f.minimum_authn_epoch=(o.data->>'minimumAuthnEpoch')::bigint
  WHERE e.route=:route::integer AND e.account_id=:account_id::uuid AND e.version=1
    AND a.state='deleted' AND a.authn_fenced AND a.minimum_authn_epoch>=f.minimum_authn_epoch
    AND o.type='com.rezics.access.account-tombstoned.v1' AND o.subject=e.account_id::text
    AND o.payload_state='present' AND o.data=:data::jsonb AND o.recorded_at=:time::timestamptz
  LIMIT 1 FOR SHARE OF a,e
), admitted AS (
  INSERT INTO search.erasure_progress AS p
    (partition_no,account_id,version,at,protocol,phase,personal_requested,copies_requested,due_at)
  SELECT :home::integer,account_id,version,at,1,'sealing',:personal::boolean,NOT :personal::boolean,statement_timestamp()
  FROM original
  ON CONFLICT (partition_no,account_id) DO UPDATE SET
    personal_requested=p.personal_requested OR EXCLUDED.personal_requested,
    copies_requested=p.copies_requested OR EXCLUDED.copies_requested,
    due_at=COALESCE(p.due_at,EXCLUDED.due_at)
  WHERE (p.version,p.at)=(EXCLUDED.version,EXCLUDED.at) AND NOT p.acked
    AND CASE WHEN :personal::boolean THEN NOT p.personal_requested ELSE NOT p.copies_requested END
  RETURNING true AS received
)
SELECT EXISTS(SELECT FROM admitted) OR EXISTS(
  SELECT FROM original e JOIN search.erasure_progress p ON p.partition_no=:home::integer
    AND (p.account_id,p.version,p.at)=(e.account_id,e.version,e.at)
  WHERE CASE WHEN p.acked THEN p.phase='done' AND p.personal_complete AND p.source_complete
    AND EXISTS(
      SELECT FROM access.erasure_acknowledgement a
      WHERE a.route=:route::integer AND a.account_id=e.account_id AND a.participant='search'
        AND a.outcome=CASE WHEN p.ever_applied THEN 'erased' ELSE 'none' END AND a.retained='[]'::jsonb
    )
    WHEN :personal::boolean THEN p.personal_requested ELSE p.copies_requested END
) AS received LIMIT 1;

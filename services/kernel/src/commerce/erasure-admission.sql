-- The relay inserts its receipt before calling the native admission. A
-- queued pre-conversion SDK delivery reuses that same receipt and barrier.
WITH original AS (
  SELECT e.route,e.account_id
  FROM access.erasure e JOIN access.account a USING (route,account_id)
  JOIN core.outbox o ON o.partition_no=(e.route >> 4)
  JOIN core.history_event_consumer c USING(partition_no,position,event_seq)
  WHERE e.route=:route::integer AND e.account_id=:account_id::uuid AND e.version=1
    AND a.state='deleted' AND a.authn_fenced
    AND o.position=:position::text::bigint AND o.id=:event_id::uuid AND o.epoch=:epoch::integer
    AND o.type='com.rezics.access.account-tombstoned.v1'
    AND o.subject=e.account_id::text AND o.data->>'accountId'=e.account_id::text
    AND c.consumer='commerce_erasure'
  LIMIT 1
), admitted AS (
  INSERT INTO commerce.erasure_progress(route,account_id,had_data)
  SELECT route,account_id,false FROM original
  ON CONFLICT (route,account_id) DO NOTHING
)
SELECT true AS valid FROM original LIMIT 1;

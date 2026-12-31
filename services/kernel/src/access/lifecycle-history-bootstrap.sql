-- Deployment writes a single Global slot without an attributed basis. The
-- installation marker survives native erasure with *both* fields cleared.
-- A revoked grant is not required for replay or for history retirement.
SELECT o.position::text AS position
FROM core.outbox o
JOIN core.consumer_checkpoint d ON d.partition_no=o.partition_no AND d.consumer='effects'
JOIN access.governance_bootstrap g ON g.route=0 AND g.resource_id='00000000-0000-8000-8000-000000000000'::uuid
WHERE o.partition_no=0 AND o.position=:position::bigint AND o.event_seq=0 AND o.event_count=1
  AND o.type='com.rezics.access.governance.bootstrapped.v1' AND o.history_roles=1
  AND d.position>=o.position AND d.epoch>=o.epoch
  AND ((g.account_id=:account_id::uuid AND g.transaction_id IS NOT NULL)
       OR (g.account_id IS NULL AND g.transaction_id IS NULL))
  AND NOT EXISTS (
    SELECT FROM editorial.write_basis b WHERE b.partition_no=o.partition_no AND b.position=o.position
  )
  AND NOT EXISTS (
    SELECT FROM core.history_event_consumer c
    WHERE (c.partition_no,c.position,c.event_seq)=(o.partition_no,o.position,o.event_seq) AND c.state='open'
  )
  AND (
    (o.payload_state='present' AND o.subject=g.resource_id::text AND o.data=jsonb_build_object(
      'accountId',:account_id::uuid,'role','platform.governance',
      'resource',jsonb_build_object('route',g.route,'id',g.resource_id)))
    OR (o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb)
  )
LIMIT 1 FOR SHARE OF o,d,g;

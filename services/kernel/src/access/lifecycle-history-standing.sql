-- Setup services share this event type. Only the original organization
-- delegation can release this account's command and event copies.
SELECT s.transaction_id
FROM access.standing_parent_installation s
JOIN editorial.write_basis b ON b.partition_no=0 AND b.transaction_id=s.transaction_id
JOIN core.outbox o USING (partition_no,epoch,position)
JOIN access.governance_bootstrap g ON g.route=s.route AND g.resource_id=s.resource_id
WHERE s.route=0 AND s.resource_id='00000000-0000-8000-8000-000000000000'::uuid
  AND s.actions=ARRAY['organization:create']::text[] AND s.transaction_id=:transaction_id::uuid
  AND b.position=:position::bigint AND b.principal_kind='account' AND b.principal_id=:account_id::uuid
  AND b.client_id='governance-bootstrap' AND b.requested_by IS NULL
  AND (g.account_id=b.principal_id OR (g.account_id IS NULL AND g.transaction_id IS NULL))
  AND o.event_seq=0 AND o.event_count=1 AND o.type='com.rezics.access.standing-parent.installed.v1'
  AND (
    (o.payload_state='present' AND o.subject=s.resource_id::text AND o.data=jsonb_build_object(
      'resource',jsonb_build_object('route',s.route,'id',s.resource_id),'actions',s.actions))
    OR (o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb)
  )
LIMIT 1 FOR SHARE OF s,b,o,g;

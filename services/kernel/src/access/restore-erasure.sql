-- unbound: account and native progress are unique on this same partition and route, including the original obligation.
SELECT e.workflow_until IS NOT NULL
   AND e.completed_at IS NOT NULL
   AND e.frontier IS NOT NULL AND jsonb_array_length(e.frontier)<=4096
   AND NOT EXISTS (
     SELECT 1 FROM jsonb_array_elements(e.frontier) AS head
     WHERE NOT EXISTS (
       SELECT 1 FROM core.consumer_checkpoint c
       WHERE c.partition_no=(head->>'partition')::integer AND c.consumer='effects'
         AND c.position>=(head->>'position')::bigint
     )
   )
   AND NOT EXISTS (
     SELECT 1 FROM access.erasure_locator_work w
     WHERE w.state <> 'done' AND w.state <> 'resolved' AND w.opened_at <= e.workflow_until
   )
   AND NOT EXISTS (
     SELECT 1 FROM access.erasure_late_item l
     WHERE l.route=e.route AND l.account_id=e.account_id AND l.resolved_at IS NULL
   )
   AND EXISTS (SELECT 1 FROM access.main_erasure_receiving WHERE partition_no=0 AND singleton)
   AND EXISTS (
     SELECT 1 FROM access.erasure_acknowledgement h
     WHERE h.route=e.route AND h.account_id=e.account_id AND h.participant='shared-history'
       AND h.outcome=:platform_history::text AND h.retained='[]'::jsonb
   )
   AND d.version=e.version AND d.at=e.at AND d.receipt_id=o.receipt_id
   AND d.minimum_authn_epoch=o.minimum_authn_epoch AND NOT d.late_items
   AND d.workflow_until=:workflow_until::bigint AND d.revision=:revision::bigint
   AND d.outcomes=:outcomes::jsonb AS complete
FROM access.erasure e JOIN access.account a USING (route, account_id)
JOIN access.auth_erasure_obligation o USING (route, account_id)
JOIN access.main_erasure_evidence d USING (route, account_id)
WHERE e.route=:route::integer AND e.account_id=:account_id::uuid
  AND o.partition_no=:route / 16 AND e.version=:version::integer AND e.at=:at::text::timestamptz
  AND a.state='deleted' AND a.authn_fenced AND a.minimum_authn_epoch>=o.minimum_authn_epoch
  AND o.version=e.version AND o.at=e.at AND o.receipt_id=:receipt_id::uuid
  AND o.minimum_authn_epoch=:floor::bigint AND o.ordinal=:ordinal::bigint
LIMIT 1;

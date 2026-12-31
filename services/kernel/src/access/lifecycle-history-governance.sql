-- The issuing home keeps the original root. Every parked or retried session
-- delivery is a live reader, even after a subsequent state transition.
SELECT c.continuation_id AS "continuationId", c.operation_key AS "operationKey",
       c.minimum_authn_epoch::text AS floor, c.barrier_transaction_id AS "transactionId",
       to_regclass('platform_control.installation') IS NOT NULL AS platform,
       to_regclass('access.operator_fence_job') IS NOT NULL AND EXISTS (
         SELECT FROM access.governance_delivery g
         WHERE g.route=c.route AND g.transaction_id=c.barrier_transaction_id
           AND g.continuation_id=c.continuation_id FOR SHARE OF g
       ) AS "operatorDelivered",
       (NOT :suspension::boolean OR EXISTS (
         SELECT FROM core.history_event_consumer s
         WHERE (s.partition_no,s.position,s.event_seq,s.consumer)=(o.partition_no,o.position,0,'suspension_auth')
           AND s.workflow_id=concat('fx:',o.epoch,':',o.partition_no,':',o.position,':0:suspension_auth')
           AND s.state='completed' AND s.coordinate_only
         FOR SHARE OF s
       )) AS "sessionsDone",
       EXISTS (
         SELECT FROM core.history_event_consumer f
         WHERE (f.partition_no,f.position,f.event_seq,f.consumer)=(o.partition_no,o.position,0,'operator_fence')
           AND f.workflow_id=concat('fx:',o.epoch,':',o.partition_no,':',o.position,':0:operator_fence')
           AND f.state='completed' AND f.coordinate_only
         FOR SHARE OF f
       ) AS "platformDone"
FROM access.committed_continuation c
JOIN core.outbox o ON o.partition_no=:route::integer / 16 AND o.position=:position::bigint AND o.event_seq=0
WHERE c.route=:route::integer AND c.account_id=:account_id::uuid AND c.barrier_receipt_id=:receipt_id::uuid
LIMIT 1 FOR SHARE OF c,o;

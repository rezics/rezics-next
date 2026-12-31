-- The native writer issues localTarget only with its locked terminal transition.
-- A remote receipt needs the separate acknowledgement retained on expiry.
-- Never filter a contradictory header or target out of these two keyed reads.
WITH operation AS MATERIALIZED (
  SELECT account_id, operation_id, source_digest, phase, confirmed_at, target_count,
         request->>'action' AS action, request->>'collectionId' AS collection_id,
         CASE WHEN request->>'collectionId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
              THEN get_byte(uuid_send((request->>'collectionId')::uuid),10)*256
                 + get_byte(uuid_send((request->>'collectionId')::uuid),11) END AS destination
  FROM library.bulk_operation
  WHERE route=:route::integer AND operation_id=:operation_id::uuid
  FOR SHARE
), target AS MATERIALIZED (
  SELECT account_id, operation_id, ordinal, source_digest, target_kind, target, state, reason,
         resulting_member_id, receipt, evidence
  FROM library.bulk_target
  WHERE route=:route::integer AND operation_id=:operation_id::uuid AND ordinal=:ordinal::integer
  FOR SHARE
)
SELECT true AS verified
FROM core.receipt r
-- Eventless commands have no write basis. The original association must
-- still come from the same transaction as this exact present response.
JOIN core.history_locator l ON l.partition_no=r.partition_no AND l.account_route=:route::integer
  AND l.account_id=r.principal_id AND l.artifact_type='command-receipt/v1' AND l.locator=:locator::bytea
  AND l.minimizer_version=1 AND l.state='pending' AND l.xmin=r.xmin
JOIN core.history_seal s ON s.partition_no=r.partition_no AND s.account_route=:barrier_route::integer
  AND s.account_id=:barrier_id::uuid AND s.phase IN ('sealed','complete') AND s.barrier_id=s.account_id
JOIN access.erasure e ON e.route=s.account_route AND e.account_id=s.account_id
  AND e.version=:barrier_version::integer AND e.at::text=:barrier_at::text
LEFT JOIN operation o ON true
LEFT JOIN target t ON true
WHERE r.partition_no=:partition_no::integer AND r.principal_kind='account' AND r.principal_id=:account_id::uuid
  AND r.command_kind=:command_kind::text AND r.history_kind_id=:kind_id::integer AND r.history_roles=:owner_count::integer
  AND r.idempotency_key=:storage_key::text AND r.payload_state='present'
  AND (o.operation_id IS NULL OR (
    o.account_id=r.principal_id AND o.phase<>'preview' AND o.confirmed_at IS NOT NULL
    AND o.source_digest=r.response->>'sourceDigest'
    AND :ordinal::integer<o.target_count
    AND CASE WHEN :local_action::nullable(text) IS NULL THEN o.action IN ('add_to_collection','remove_from_collection')
               AND o.destination<>:route::integer AND (o.destination >> 4)=r.partition_no
             ELSE o.action=:local_action::nullable(text)
               AND CASE WHEN o.action IN ('set_status','remove_from_library') THEN o.collection_id IS NULL
                        ELSE o.destination=:route::integer END END
  ))
  AND CASE WHEN :local_action::nullable(text) IS NULL THEN
    t.operation_id IS NULL AND NOT (r.response ? 'localTarget') AND EXISTS (
      SELECT FROM library.bulk_receipt_ack a
      WHERE a.route=:route::integer AND a.transaction_id=r.transaction_id
        AND a.evidence_digest=sha256(convert_to(r.response::text,'UTF8')) FOR SHARE OF a
    )
    ELSE r.response->'localTarget'=jsonb_build_object('action',:local_action::nullable(text),'route',:route::integer)
  END
  AND (t.operation_id IS NULL OR (
    t.operation_id=o.operation_id AND t.account_id=r.principal_id AND t.source_digest=o.source_digest
    AND t.target_kind=CASE WHEN o.action='remove_from_collection' THEN 'occurrence' ELSE 'subject' END
    AND t.target->>'kind'=t.target_kind AND t.target->>'operationId'=o.operation_id::text
    AND t.target->>'ordinal'=t.ordinal::text AND (t.target->>'collectionId') IS NOT DISTINCT FROM o.collection_id
    AND t.receipt=r.response->'receipt' AND t.evidence=r.response AND t.state=r.response->>'outcome'
    AND t.reason IS NOT DISTINCT FROM r.response->>'reason'
    AND t.resulting_member_id::text IS NOT DISTINCT FROM r.response->>'resultingMemberId'
    AND r.request_digest=sha256(convert_to(t.source_digest||':'||t.target::text,'UTF8'))
  ))
LIMIT 1 FOR SHARE OF r,l,s,e;

-- The live source holds the account, operation, raw target window and active destination.
-- Reconstruct every locator from immutable source data. No foreign receipt is changed.
WITH page AS MATERIALIZED (
  SELECT t.ordinal,t.state,t.reason,t.resulting_member_id,t.evidence,t.receipt,t.source_digest,
    o.phase,o.confirmed_at,k.candidates,k.retired_transaction_id
  FROM jsonb_to_recordset(:keys::jsonb)
    AS k(ordinal bigint,candidates text[],retired_transaction_id uuid)
  JOIN library.bulk_target t ON t.route=:route::integer AND t.account_id=:account_id::uuid
    AND t.operation_id=:operation_id::uuid AND t.ordinal=k.ordinal
  JOIN library.bulk_operation o ON (o.route,o.operation_id,o.account_id,o.source_digest)=
    (t.route,t.operation_id,t.account_id,t.source_digest)
  WHERE t.ordinal<o.target_count AND t.target->>'kind'=t.target_kind
    AND t.target->'ordinal'=to_jsonb(t.ordinal::text) AND t.target->>'operationId'=o.operation_id::text
    AND t.created_transaction_id::text=o.initiator->>'recordedTransactionId'
    AND o.initiator->'operation'->>'id'=o.operation_id::text
    AND o.initiator->>'initiatorAccountId'=o.account_id::text
    AND o.initiator->'actor'->>'accountId'=o.account_id::text
    AND o.creation_receipt->>'principalId'=o.account_id::text
    AND o.request->>'collectionId'=t.target->>'collectionId'
    AND ((o.request->>'action'='add_to_collection' AND t.target_kind='subject')
      OR (o.request->>'action'='remove_from_collection' AND t.target_kind='occurrence'
        AND t.collection_id::text=t.target->>'collectionId' AND t.member_id::text=t.target->>'memberId'))
    AND t.receipt=jsonb_build_object(
      'partition',:partition_no::integer,'principalKind','account','principalId',t.account_id,
      'commandKind','library.collectionBulk.target','key',t.operation_id::text||':'||t.ordinal::text,
      'digest',encode(sha256(convert_to(t.source_digest||':'||t.target::text,'UTF8')),'hex'))
), matches AS MATERIALIZED (
  -- Include minimized and contradictory rows. Either still defeats absence.
  SELECT p.ordinal,c.*,count(*) OVER (PARTITION BY p.ordinal) AS copies
  FROM page p CROSS JOIN LATERAL (
    SELECT r.transaction_id,r.idempotency_key,r.request_digest,r.payload_state,r.history_kind_id,r.history_roles,
      r.response::text=p.evidence::text AS exact_response,r.response='null'::jsonb AS cleared
    FROM core.receipt r
    WHERE r.partition_no=:partition_no::integer AND r.principal_kind='account' AND r.principal_id=:account_id::uuid
      AND r.command_kind='library.collectionBulk.target' AND r.idempotency_key=ANY(p.candidates)
    LIMIT 2
  ) c
), acknowledged AS MATERIALIZED (
  SELECT p.ordinal,m.transaction_id,m.payload_state,sha256(convert_to(p.evidence::text,'UTF8')) AS evidence_digest
  FROM page p JOIN matches m USING (ordinal)
  WHERE p.confirmed_at IS NOT NULL AND p.phase<>'preview'
    AND p.state IN ('applied','no_effect','conflict','denied','failed','cancelled')
    AND m.copies=1 AND m.history_kind_id=4000 AND m.history_roles BETWEEN 1 AND 64
    AND m.idempotency_key<>p.receipt->>'key'
    AND encode(m.request_digest,'hex')=p.receipt->>'digest'
    AND ((m.payload_state='present' AND m.exact_response)
      OR (m.payload_state='minimized' AND m.cleared AND m.transaction_id=p.retired_transaction_id))
    AND NOT (p.evidence ? 'localTarget') AND p.evidence @> jsonb_build_object(
      'operationId',:operation_id::uuid,'ordinal',p.ordinal::text,'sourceDigest',p.source_digest,
      'transactionId',m.transaction_id,'outcome',p.state,'reason',p.reason,'resultingMemberId',p.resulting_member_id)
    AND p.evidence->'receipt'=p.receipt
), recorded AS (
  INSERT INTO library.bulk_receipt_ack (route,transaction_id,evidence_digest)
  SELECT :route::integer,transaction_id,evidence_digest FROM acknowledged WHERE payload_state='present'
  ON CONFLICT DO NOTHING RETURNING transaction_id,evidence_digest
), eligible AS (
  SELECT a.ordinal FROM acknowledged a
  LEFT JOIN recorded r ON r.transaction_id=a.transaction_id
  LEFT JOIN LATERAL (
    SELECT transaction_id,evidence_digest FROM library.bulk_receipt_ack
    WHERE route=:route::integer AND transaction_id=a.transaction_id LIMIT 1
  ) prior ON true
  -- A previous History receiver already holds the minimized proof. Only a
  -- present response needs a new marker. Never supersede a contradictory one.
  WHERE r.evidence_digest=a.evidence_digest OR prior.evidence_digest=a.evidence_digest
    OR (a.payload_state='minimized' AND prior.transaction_id IS NULL)
  UNION ALL
  SELECT p.ordinal FROM page p
  WHERE p.confirmed_at IS NULL AND p.phase IN ('preview','completed')
    AND p.evidence IS NULL AND p.resulting_member_id IS NULL
    AND ((p.state='pending' AND p.reason IS NULL)
      OR (p.phase='completed' AND p.state='cancelled' AND p.reason='cancel_requested'))
    AND NOT EXISTS (SELECT FROM matches m WHERE m.ordinal=p.ordinal)
)
DELETE FROM library.bulk_target t USING eligible e
WHERE t.route=:route::integer AND t.operation_id=:operation_id::uuid
  AND t.account_id=:account_id::uuid AND t.ordinal=e.ordinal
RETURNING t.ordinal;

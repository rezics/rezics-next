-- Reconcile public ACK coordinates with their retained Subject Create evidence.
-- Without an idempotency key, receipt lookup uses the home/account/command index prefix.
WITH requested AS (
  SELECT input.ordinal, input."subjectId" AS subject_id, input."actorId" AS actor_id,
         input."expectedLabel" AS expected_label,
         get_byte(uuid_send(input."subjectId"), 10) * 256 +
           get_byte(uuid_send(input."subjectId"), 11) AS route
  FROM jsonb_to_recordset($1::jsonb)
       AS input(ordinal integer, "subjectId" uuid, "actorId" uuid, "expectedLabel" text)
)
SELECT w.ordinal, w.subject_id::text AS "subjectId", w.actor_id::text AS "actorId", w.route,
       b.partition_no AS "partitionNo", b.epoch, b.position::text AS position,
       b.transaction_id::text AS "transactionId",
       receipts.matched_count AS "matchedReceiptCount",
       receipts.created_us AS "receiptCreatedUs",
       events.subject_count AS "createdEventCount",
       events.matched_count AS "matchedCreatePayloadCount",
       events.position_count AS "positionCreateEventCount"
FROM requested w
LEFT JOIN LATERAL (
  SELECT subject.recorded_transaction_id
  FROM semantic.subject
  WHERE (subject.route, subject.subject_id) = (w.route, w.subject_id)
  LIMIT 1
) s ON true
LEFT JOIN LATERAL (
  SELECT revision.recorded_transaction_id
  FROM semantic.revision
  WHERE (revision.route, revision.subject_id, revision.revision) = (w.route, w.subject_id, 1)
    AND revision.kind = 'create'
    AND revision.recorded_transaction_id = s.recorded_transaction_id
  LIMIT 1
) r ON true
LEFT JOIN LATERAL (
  SELECT basis.partition_no, basis.transaction_id, basis.epoch, basis.position
  FROM editorial.write_basis basis
  WHERE (basis.partition_no, basis.transaction_id) = (w.route >> 4, r.recorded_transaction_id)
    AND basis.principal_kind = 'account' AND basis.principal_id = w.actor_id
  LIMIT 1
) b ON true
LEFT JOIN LATERAL (
  SELECT count(*)::integer AS matched_count,
         (extract(epoch FROM min(c.created_at)) * 1000000)::bigint::text AS created_us
  FROM core.receipt c
  WHERE b.transaction_id IS NOT NULL
    AND c.partition_no = b.partition_no
    AND c.principal_kind = 'account' AND c.principal_id = w.actor_id
    AND c.command_kind = 'subject.create' AND c.payload_state = 'present'
    AND (c.transaction_id, c.position, c.epoch) = (b.transaction_id, b.position, b.epoch)
    AND c.response->>'id' = w.subject_id::text
    AND c.response->>'type' = 'schema:Book'
    AND c.response->>'revision' = '1'
    AND c.response#>>'{labels,en}' = w.expected_label
) receipts ON true
LEFT JOIN LATERAL (
  SELECT count(*) FILTER (WHERE o.subject = w.subject_id::text)::integer AS subject_count,
         count(*) FILTER (
           WHERE o.subject = w.subject_id::text AND o.epoch = b.epoch
             AND o.payload_state = 'present' AND o.data->>'id' = w.subject_id::text
         )::integer AS matched_count,
         count(*)::integer AS position_count
  FROM core.outbox o
  WHERE b.transaction_id IS NOT NULL
    AND (o.partition_no, o.position) = (b.partition_no, b.position)
    AND o.type = 'com.rezics.subject.created.v1'
) events ON true
ORDER BY w.ordinal;

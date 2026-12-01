-- One native outbox range seek per changed home, including non-birth events for coverage.
WITH wanted AS (
  SELECT input.home, input.lo, input.hi
  FROM jsonb_to_recordset($1::jsonb) AS input(home integer, lo bigint, hi bigint)
), retained AS MATERIALIZED (
  SELECT event.*,
         CASE WHEN event.type = 'com.rezics.subject.created.v1'
                AND event.payload_state = 'present'
                AND event.subject ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                AND event.data = jsonb_build_object('id', event.subject)
           THEN event.subject::uuid END AS subject_id
  FROM wanted w
  CROSS JOIN LATERAL (
    SELECT o.partition_no, o.position, o.event_seq, o.event_count, o.epoch, o.id, o.type,
           CASE WHEN o.type = 'com.rezics.subject.created.v1' THEN o.subject END AS subject,
           CASE WHEN o.type = 'com.rezics.subject.created.v1' THEN o.data END AS data,
           o.payload_state
    FROM core.outbox o
    WHERE o.partition_no = w.home AND o.position > w.lo AND o.position <= w.hi
    ORDER BY o.position, o.event_seq
  ) event
)
SELECT o.partition_no AS home, o.position::text, o.event_seq AS "eventSeq",
       o.event_count AS "eventCount", o.epoch,
       o.type = 'com.rezics.subject.created.v1' AS "isBirth",
       CASE WHEN o.type = 'com.rezics.subject.created.v1' THEN o.id::text END AS "eventId",
       o.subject_id::text AS "subjectId",
       CASE WHEN b.transaction_id IS NOT NULL
            THEN CASE WHEN identity.revision = 1 AND identity.kind = 'create'
                      THEN s.type ELSE original.birth_type END
       END AS "birthType",
       b.transaction_id::text AS "transactionId"
FROM retained o
CROSS JOIN LATERAL (
  SELECT get_byte(uuid_send(o.subject_id), 10) * 256 + get_byte(uuid_send(o.subject_id), 11) AS route
) address
LEFT JOIN LATERAL (
  SELECT s.subject_id, s.type, s.recorded_transaction_id
  FROM semantic.subject s
  WHERE address.route >> 4 = o.partition_no
    AND s.route = address.route AND s.subject_id >= o.subject_id
  ORDER BY s.subject_id
  LIMIT 1
) s ON s.subject_id = o.subject_id
LEFT JOIN LATERAL (
  -- Type changes have an identity revision and the created payload itself has only an ID.
  SELECT r.revision, r.kind, r.recorded_transaction_id
  FROM semantic.revision r
  WHERE s.recorded_transaction_id IS NOT NULL
    AND (r.route, r.subject_id) = (address.route, o.subject_id)
    AND r.kind IN ('create', 'identity')
  ORDER BY r.revision DESC
  LIMIT 1
) identity ON true
LEFT JOIN LATERAL (
  SELECT r.recorded_transaction_id
  FROM semantic.revision r
  WHERE identity.revision > 1
    AND (r.route, r.subject_id, r.revision) = (address.route, o.subject_id, 1)
    AND r.kind = 'create' AND r.recorded_transaction_id = s.recorded_transaction_id
  LIMIT 1
) birth ON true
LEFT JOIN LATERAL (
  SELECT b.transaction_id, b.principal_kind, b.principal_id
  FROM editorial.write_basis b
  WHERE (b.partition_no, b.position, b.epoch) = (o.partition_no, o.position, o.epoch)
    AND b.transaction_id = CASE
      WHEN identity.revision = 1 AND identity.kind = 'create'
       AND identity.recorded_transaction_id = s.recorded_transaction_id
        THEN identity.recorded_transaction_id
      ELSE birth.recorded_transaction_id
    END
  LIMIT 1
) b ON true
LEFT JOIN LATERAL (
  -- The transaction is not a seek key for subject.create receipts. Read the whole
  -- bounded principal/home prefix or refuse it; a truncated prefix cannot prove uniqueness.
  SELECT CASE WHEN count(*) <= 128 AND count(*) FILTER (WHERE matched) = 1
                   AND count(*) FILTER (WHERE matched AND payload_state = 'present'
                       AND response->>'id' = o.subject_id::text
                       AND response->'revision' = '1'::jsonb
                       AND response->>'type' ~ '^[a-z][a-z0-9_]*:[A-Za-z][A-Za-z0-9_]*$') = 1
              THEN min(response->>'type') FILTER (WHERE matched) END AS birth_type
  FROM (
    SELECT (c.transaction_id,c.epoch,c.position) = (b.transaction_id,o.epoch,o.position) AS matched,
           c.payload_state,c.response
    FROM core.receipt c
    WHERE identity.revision > 1 AND b.transaction_id IS NOT NULL
      AND (c.partition_no,c.principal_kind,c.principal_id,c.command_kind)
          = (o.partition_no,b.principal_kind,b.principal_id,'subject.create')
    ORDER BY c.idempotency_key
    LIMIT 129
  ) bounded_receipts
) original ON true
ORDER BY o.partition_no, o.position, o.event_seq;

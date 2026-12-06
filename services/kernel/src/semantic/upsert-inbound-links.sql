-- Only Global links contribute to stored aggregate counts.
WITH input AS NOT MATERIALIZED (SELECT :route::integer AS route), changes AS MATERIALIZED (
  SELECT change.*, COALESCE(change.context_id, '00000000-0000-8000-8000-000000000000'::uuid) AS ctx, COALESCE(change.suppressed, false) AS suppression, :transaction_id::uuid AS transaction_id
  FROM jsonb_to_recordset(:changes::jsonb) AS change(
    erasure_roles jsonb, context_id uuid, suppressed boolean, subject_id uuid, property text, source_subject_id uuid, statement_id uuid,
    source_revision integer, source_security_revision bigint, present boolean,
    source_type text, source_published_at timestamptz, order_key text, filter_value uuid
  )
), accepted AS MATERIALIZED (
  SELECT c.*, COALESCE(old.present, false) AS was_present
  FROM changes c CROSS JOIN input LEFT JOIN LATERAL (
    SELECT * FROM semantic.inbound_link old
    WHERE old.route = input.route AND old.subject_id = c.subject_id AND old.context_id = c.ctx AND old.property = c.property
      AND old.source_subject_id = c.source_subject_id AND old.statement_id = c.statement_id
      AND old.filter_value = c.filter_value
    LIMIT 1
  ) old ON true
  WHERE old.source_revision IS NULL OR old.source_revision < c.source_revision
     OR (old.source_revision = c.source_revision AND old.source_security_revision < c.source_security_revision)
), written AS (
  INSERT INTO semantic.inbound_link (
    route, subject_id, context_id, property, source_subject_id, statement_id, source_revision,
    source_security_revision, present, suppressed, recorded_transaction_id, erasure_roles, source_type, source_published_at, order_key, filter_value
  )
  SELECT input.route, subject_id, ctx, property, source_subject_id, statement_id, source_revision,
    source_security_revision, present, suppression, transaction_id, erasure_roles, source_type, source_published_at, order_key, filter_value FROM accepted CROSS JOIN input
  ON CONFLICT (route, subject_id, context_id, property, source_subject_id, statement_id, filter_value)
  DO UPDATE SET source_revision = EXCLUDED.source_revision,
    source_security_revision = EXCLUDED.source_security_revision, present = EXCLUDED.present, suppressed = EXCLUDED.suppressed,
    recorded_transaction_id = EXCLUDED.recorded_transaction_id, erasure_roles = EXCLUDED.erasure_roles,
    source_type = EXCLUDED.source_type,
    source_published_at = COALESCE(semantic.inbound_link.source_published_at, EXCLUDED.source_published_at),
    order_key = EXCLUDED.order_key
  RETURNING subject_id
), totals AS (
  SELECT subject_id, property, filter_value, sum(present::integer - COALESCE(was_present, false)::integer) AS delta
  FROM accepted
  WHERE ctx = '00000000-0000-8000-8000-000000000000'
  GROUP BY subject_id, property, filter_value
)
INSERT INTO semantic.inbound_link_count(route, subject_id, property, filter_value, value)
SELECT input.route, d.subject_id, d.property, d.filter_value, COALESCE(c.value, 0) + d.delta
FROM totals d CROSS JOIN input
LEFT JOIN LATERAL (
  SELECT c.value FROM semantic.inbound_link_count c
  WHERE c.route = input.route AND c.subject_id = d.subject_id
    AND c.property = d.property AND c.filter_value = d.filter_value
  LIMIT 1
) c ON true
WHERE d.delta <> 0
ON CONFLICT (route, subject_id, property, filter_value)
DO UPDATE SET value = EXCLUDED.value;

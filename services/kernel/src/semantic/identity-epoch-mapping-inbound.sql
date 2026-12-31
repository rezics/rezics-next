-- Only Global links contribute to stored aggregate counts.
WITH input AS NOT MATERIALIZED (SELECT $1::integer AS route), proposed AS MATERIALIZED (
  SELECT change.*, COALESCE(change.context_id, '00000000-0000-8000-8000-000000000000'::uuid) AS ctx, COALESCE(change.suppressed, false) AS suppression, $2::uuid AS transaction_id
  FROM jsonb_to_recordset($3::jsonb) AS change(
    context_id uuid, suppressed boolean, subject_id uuid, property text, source_subject_id uuid, statement_id uuid,
    source_revision integer, source_security_revision bigint, source_key_revision integer, present boolean,
    outbound_order text, source_date_version bigint, source_type text, order_key text, filter_value uuid
  )
), sources AS MATERIALIZED (
  SELECT source_subject_id, statement_id, semantic.relation_source_copy_allowed(source_subject_id, statement_id) AS allowed
  FROM (SELECT DISTINCT source_subject_id, statement_id FROM proposed) AS keys
), changes AS MATERIALIZED (
  SELECT proposed.* FROM proposed JOIN sources USING (source_subject_id, statement_id) WHERE sources.allowed
), receiver AS MATERIALIZED (
  -- The same home fence commits this page and increments position. A conflicting writer must retry.
  SELECT epoch, position + 1 AS position FROM core.partition
  WHERE partition_no = $1::integer / 16 AND write_state = 'active'
), accepted AS MATERIALIZED (
  SELECT c.*, COALESCE(old.present, false) AS was_present, old.source_type AS old_type, old.order_key AS old_order,
    c.present AND NOT c.suppression AND NOT COALESCE(old.present AND NOT old.suppressed, false)
      AND c.ctx = '00000000-0000-8000-8000-000000000000' AND c.filter_value = '00000000-0000-0000-0000-000000000000'
      AND c.property IN ('schema:exampleOfWork', 'schema:author') AS arriving,
    CASE WHEN c.present AND NOT c.suppression THEN old.arrival_epoch END AS prior_epoch,
    CASE WHEN c.present AND NOT c.suppression THEN old.arrival_position END AS prior_position,
    CASE WHEN c.outbound_order IS DISTINCT FROM old.outbound_order THEN COALESCE(c.source_date_version,-1)
         ELSE GREATEST(COALESCE(c.source_date_version,-1), old.source_date_version) END AS date_version,
    c.outbound_order IS DISTINCT FROM old.outbound_order OR
      COALESCE(c.source_date_version,-1) >= COALESCE(old.source_date_version,-1) AS use_date,
    GREATEST(COALESCE(c.source_key_revision, c.source_revision), old.source_key_revision) AS key_revision,
    COALESCE(c.source_key_revision, c.source_revision) >= COALESCE(old.source_key_revision, 0) AS use_keys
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
    arrival_epoch, arrival_position,
    outbound_order, source_date_version, source_security_revision, source_key_revision, present, suppressed, recorded_transaction_id, source_type, order_key, filter_value
  )
  SELECT input.route, subject_id, ctx, property, source_subject_id, statement_id, source_revision,
    CASE WHEN arriving THEN (SELECT epoch FROM receiver) ELSE prior_epoch END,
    CASE WHEN arriving THEN (SELECT position FROM receiver) ELSE prior_position END,
    outbound_order, date_version, source_security_revision, key_revision, present, suppression, transaction_id,
    CASE WHEN use_keys THEN source_type ELSE old_type END,
    CASE WHEN (CASE WHEN outbound_order='date' THEN use_date ELSE use_keys END)
      THEN order_key ELSE old_order END, filter_value FROM accepted CROSS JOIN input
  ON CONFLICT (route, subject_id, context_id, property, source_subject_id, statement_id, filter_value)
  DO UPDATE SET source_revision = EXCLUDED.source_revision,
    arrival_epoch = EXCLUDED.arrival_epoch, arrival_position = EXCLUDED.arrival_position,
    outbound_order = EXCLUDED.outbound_order, source_date_version = EXCLUDED.source_date_version,
    source_security_revision = EXCLUDED.source_security_revision, source_key_revision = EXCLUDED.source_key_revision,
    present = EXCLUDED.present, suppressed = EXCLUDED.suppressed,
    recorded_transaction_id = EXCLUDED.recorded_transaction_id,
    source_type = EXCLUDED.source_type, order_key = EXCLUDED.order_key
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

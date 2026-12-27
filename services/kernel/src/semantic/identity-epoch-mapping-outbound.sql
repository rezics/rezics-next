-- Only Global links contribute to stored aggregate counts.
WITH input AS NOT MATERIALIZED (SELECT $1::integer AS route), proposed AS MATERIALIZED (
  SELECT change.*, COALESCE(change.context_id, '00000000-0000-8000-8000-000000000000'::uuid) AS ctx, COALESCE(change.suppressed, false) AS suppression, $2::uuid AS transaction_id
  FROM jsonb_to_recordset($3::jsonb) AS change(
    context_id uuid, suppressed boolean, subject_id uuid, property text, filter_value uuid, order_key text, target_subject_id uuid,
    statement_id uuid, slot_id uuid, relation boolean, source_type text, source_order_key text, outbound_order text,
    source_revision integer, source_security_revision bigint, source_key_revision integer, source_date_version bigint, target_date_version bigint,
    target_revision integer, target_type text,
    external text, value text, present boolean
  )
), sources AS MATERIALIZED (
  SELECT subject_id, statement_id, semantic.relation_source_copy_allowed(subject_id, statement_id) AS allowed
  FROM (SELECT DISTINCT subject_id, statement_id FROM proposed) AS keys
), changes AS MATERIALIZED (
  SELECT proposed.* FROM proposed JOIN sources USING (subject_id, statement_id) WHERE sources.allowed
), checked AS MATERIALIZED (
  SELECT c.*, old.ctid AS old_tid, old.order_key AS old_order_key, old.target_subject_id AS old_target_subject_id,
    old.present AS was_present, old.source_type AS old_source_type, old.source_order_key AS old_source_order_key,
    CASE WHEN c.outbound_order IS DISTINCT FROM old.outbound_order THEN COALESCE(c.source_date_version,-1)
         ELSE GREATEST(COALESCE(c.source_date_version,-1),old.source_date_version) END AS holder_date,
    c.outbound_order IS DISTINCT FROM old.outbound_order OR
      COALESCE(c.source_date_version,-1) >= COALESCE(old.source_date_version,-1) AS use_date,
    old.target_date_version AS old_target_date,
    old.target_revision AS old_target_revision, old.target_type AS old_target_type,
    GREATEST(COALESCE(c.source_key_revision, c.source_revision), old.source_key_revision) AS key_revision,
    COALESCE(c.source_key_revision, c.source_revision) >= COALESCE(old.source_key_revision, 0) AS use_source_keys,
    (old.source_revision IS NULL OR c.target_subject_id <> old.target_subject_id OR
      c.outbound_order IS DISTINCT FROM old.outbound_order OR
      (COALESCE(c.target_date_version,-1),c.target_revision) >= (old.target_date_version,old.target_revision)) AS use_target_keys
  FROM changes c CROSS JOIN input
  LEFT JOIN LATERAL (
    SELECT old.*, old.ctid FROM semantic.outbound_link old
    WHERE old.route = input.route AND old.subject_id = c.subject_id AND old.context_id = c.ctx AND old.property = c.property
      AND old.filter_value = c.filter_value AND old.statement_id = c.statement_id
    ORDER BY old.source_revision DESC, old.source_security_revision DESC, old.present DESC, old.target_date_version DESC, old.target_revision DESC
    LIMIT 1
  ) old ON true
  WHERE old.source_revision IS NULL
    OR (c.source_revision, c.source_security_revision) >= (old.source_revision, old.source_security_revision)
), inactive AS (
  -- The stable-identity probe already found these exact tuples in this statement's snapshot.
  -- A tuple-id array keeps deactivation independent of the holder's display-key history.
  UPDATE semantic.outbound_link old SET present = false
  FROM input
  WHERE old.route = input.route AND old.ctid = ANY(ARRAY(
    SELECT c.old_tid FROM checked c
    WHERE c.was_present AND (c.use_target_keys OR c.outbound_order = 'position')
      AND (c.old_order_key, c.old_target_subject_id) IS DISTINCT FROM (c.order_key, c.target_subject_id)
  ))
  RETURNING old.subject_id
), written AS (
  INSERT INTO semantic.outbound_link (
    route, subject_id, context_id, property, filter_value, order_key, target_subject_id, statement_id, slot_id,
    relation, source_type, source_order_key, outbound_order, source_revision, source_security_revision, source_key_revision,
    source_date_version, target_date_version, target_revision, target_type, external, value,
    present, suppressed, recorded_transaction_id
  )
  SELECT input.route, subject_id, ctx, property, filter_value,
    CASE WHEN use_target_keys OR outbound_order = 'position' THEN order_key ELSE old_order_key END, target_subject_id, statement_id, slot_id,
    relation, CASE WHEN use_source_keys THEN source_type ELSE old_source_type END,
    CASE WHEN (CASE WHEN outbound_order='date' THEN use_date ELSE use_source_keys END)
      THEN source_order_key ELSE old_source_order_key END, outbound_order,
    source_revision, source_security_revision, key_revision,
    holder_date, CASE WHEN use_target_keys THEN COALESCE(target_date_version,-1) ELSE old_target_date END,
    CASE WHEN use_target_keys THEN target_revision ELSE old_target_revision END,
    CASE WHEN use_target_keys THEN target_type ELSE old_target_type END, external, value,
    present, suppression, transaction_id FROM checked CROSS JOIN input
  ON CONFLICT (route, subject_id, context_id, property, filter_value, order_key, target_subject_id, statement_id)
  DO UPDATE SET slot_id = EXCLUDED.slot_id, relation = EXCLUDED.relation, source_type = EXCLUDED.source_type,
    source_order_key = EXCLUDED.source_order_key, outbound_order = EXCLUDED.outbound_order,
    source_date_version = EXCLUDED.source_date_version, target_date_version = EXCLUDED.target_date_version,
    source_revision = EXCLUDED.source_revision,
    source_security_revision = EXCLUDED.source_security_revision, source_key_revision = EXCLUDED.source_key_revision,
    target_revision = EXCLUDED.target_revision,
    target_type = EXCLUDED.target_type, external = EXCLUDED.external, value = EXCLUDED.value,
    present = EXCLUDED.present, suppressed = EXCLUDED.suppressed, recorded_transaction_id = EXCLUDED.recorded_transaction_id
  RETURNING subject_id
), totals AS (
  SELECT subject_id, property, filter_value, sum(present::integer - COALESCE(was_present, false)::integer) AS delta
  FROM checked
  WHERE ctx = '00000000-0000-8000-8000-000000000000' AND relation
  GROUP BY subject_id, property, filter_value
)
INSERT INTO semantic.outbound_link_count(route, subject_id, property, filter_value, value)
SELECT input.route, d.subject_id, d.property, d.filter_value, COALESCE(c.value, 0) + d.delta
FROM totals d CROSS JOIN input
LEFT JOIN semantic.outbound_link_count c
  ON c.route = input.route AND c.subject_id = d.subject_id
 AND c.property = d.property AND c.filter_value = d.filter_value
WHERE d.delta <> 0
ON CONFLICT (route, subject_id, property, filter_value)
DO UPDATE SET value = EXCLUDED.value;

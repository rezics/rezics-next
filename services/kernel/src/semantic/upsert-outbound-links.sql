-- One winning proposal per (route, holder, Context, property, filter, statement).
-- The live ordering index moves with the row. A missing membership is the only
-- insert path. A competing insertion must abort every trigger effect and receipt.
WITH input AS NOT MATERIALIZED (SELECT :route::integer AS route), proposed AS MATERIALIZED (
  SELECT change.*, COALESCE(change.context_id, '00000000-0000-8000-8000-000000000000'::uuid) AS ctx,
    COALESCE(change.suppressed, false) AS suppression, :transaction_id::uuid AS transaction_id
  FROM jsonb_to_recordset(:changes::jsonb) AS change(
    erasure_roles jsonb, refresh_keys text,
    context_id uuid, suppressed boolean, subject_id uuid, property text, filter_value uuid, order_key text,
    target_subject_id uuid, character_target uuid, statement_id uuid, slot_id uuid, relation boolean,
    source_type text, source_order_key text, outbound_order text, source_revision integer,
    source_security_revision bigint, source_key_revision integer, source_date_version bigint,
    target_date_version bigint, target_revision integer, target_type text, external text, value text, present boolean
  )
), sources AS MATERIALIZED (
  SELECT subject_id, statement_id, semantic.relation_source_copy_allowed(subject_id, statement_id) AS allowed
  FROM (SELECT DISTINCT subject_id, statement_id FROM proposed) AS keys
), changes AS MATERIALIZED (
  SELECT proposed.* FROM proposed JOIN sources USING (subject_id, statement_id) WHERE sources.allowed
), refreshed_holder AS (
  UPDATE semantic.outbound_link AS link
  SET source_key_revision = COALESCE(c.source_key_revision, c.source_revision),
      source_date_version = COALESCE(c.source_date_version, link.source_date_version),
      source_type = c.source_type, source_order_key = c.source_order_key,
      recorded_transaction_id = c.transaction_id, erasure_roles = COALESCE(c.erasure_roles, '[]'::jsonb)
  FROM changes c CROSS JOIN input
  WHERE c.refresh_keys = 'holder' AND link.present
    AND (link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.statement_id) =
        (input.route, c.subject_id, c.ctx, c.property, c.filter_value, c.statement_id)
    AND (link.slot_id, link.target_subject_id) = (c.slot_id, c.target_subject_id)
    AND link.outbound_order IS NOT DISTINCT FROM c.outbound_order
    AND (link.source_revision, link.source_security_revision, link.suppressed) =
        (c.source_revision, c.source_security_revision, c.suppression)
    AND (COALESCE(c.source_date_version,-1), c.source_key_revision) >
        (link.source_date_version, link.source_key_revision)
), refreshed_target AS (
  UPDATE semantic.outbound_link AS link
  SET order_key = c.order_key, target_revision = c.target_revision, target_type = c.target_type,
      target_date_version = COALESCE(c.target_date_version,-1),
      recorded_transaction_id = c.transaction_id, erasure_roles = COALESCE(c.erasure_roles, '[]'::jsonb)
  FROM changes c CROSS JOIN input
  WHERE c.refresh_keys = 'target' AND link.present
    AND (link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.statement_id) =
        (input.route, c.subject_id, c.ctx, c.property, c.filter_value, c.statement_id)
    AND (link.slot_id, link.target_subject_id) = (c.slot_id, c.target_subject_id)
    AND link.outbound_order IS NOT DISTINCT FROM c.outbound_order
    AND (link.source_revision, link.source_security_revision, link.suppressed) =
        (c.source_revision, c.source_security_revision, c.suppression)
    AND (COALESCE(c.target_date_version,-1), c.target_revision) >
        (link.target_date_version, link.target_revision)
), membership AS MATERIALIZED (
  SELECT c.*, old.erasure_key AS existing_key, old.present AND old.relation AS was_counted,
    COALESCE(c.source_key_revision, c.source_revision) AS key_revision,
    COALESCE(c.source_key_revision, c.source_revision) >= old.source_key_revision AS use_source,
    c.outbound_order IS DISTINCT FROM old.outbound_order AS changed_kind,
    c.target_subject_id <> old.target_subject_id OR c.outbound_order IS DISTINCT FROM old.outbound_order OR
      (COALESCE(c.target_date_version,-1), c.target_revision) >= (old.target_date_version, old.target_revision)
      AS use_target
  FROM changes c CROSS JOIN input
  LEFT JOIN LATERAL (
    SELECT erasure_key, present, relation, source_revision, source_security_revision, source_key_revision,
           target_subject_id, outbound_order, target_date_version, target_revision
    FROM semantic.outbound_link link
    WHERE (link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.statement_id) =
          (input.route, c.subject_id, c.ctx, c.property, c.filter_value, c.statement_id)
    LIMIT 1 FOR UPDATE
  ) old ON true
  WHERE c.refresh_keys IS NULL AND (old.erasure_key IS NULL OR
    (c.source_revision, c.source_security_revision) >= (old.source_revision, old.source_security_revision))
), updated AS (
  UPDATE semantic.outbound_link AS link
  SET slot_id = c.slot_id, relation = c.relation, target_subject_id = c.target_subject_id,
      character_target = CASE WHEN c.present THEN c.character_target ELSE link.character_target END,
      order_key = CASE WHEN c.use_target OR c.outbound_order = 'position' THEN c.order_key ELSE link.order_key END,
      target_revision = CASE WHEN c.use_target THEN c.target_revision ELSE link.target_revision END,
      target_type = CASE WHEN c.use_target THEN c.target_type ELSE link.target_type END,
      target_date_version = CASE WHEN c.use_target THEN COALESCE(c.target_date_version,-1) ELSE link.target_date_version END,
      source_revision = c.source_revision, source_security_revision = c.source_security_revision,
      source_key_revision = GREATEST(c.key_revision, link.source_key_revision),
      source_type = CASE WHEN c.use_source THEN c.source_type ELSE link.source_type END,
      source_order_key = CASE
        WHEN c.changed_kind THEN c.source_order_key
        WHEN c.outbound_order = 'date' AND COALESCE(c.source_date_version,-1) < link.source_date_version
          THEN link.source_order_key
        WHEN c.outbound_order = 'date' OR c.use_source THEN c.source_order_key
        ELSE link.source_order_key END,
      source_date_version = CASE WHEN c.changed_kind THEN COALESCE(c.source_date_version,-1)
        ELSE GREATEST(COALESCE(c.source_date_version,-1), link.source_date_version) END,
      outbound_order = c.outbound_order, external = c.external, value = c.value,
      present = c.present, suppressed = c.suppression, recorded_transaction_id = c.transaction_id,
      erasure_roles = COALESCE(c.erasure_roles, '[]'::jsonb)
  FROM membership c CROSS JOIN input
  WHERE link.route = input.route AND link.erasure_key = c.existing_key
  RETURNING link.subject_id, link.context_id, link.property, link.filter_value,
    (link.present AND link.relation)::integer - c.was_counted::integer AS delta
), inserted AS (
  INSERT INTO semantic.outbound_link (
    route, subject_id, context_id, property, filter_value, order_key, target_subject_id, character_target,
    statement_id, slot_id, relation, source_type, source_order_key, outbound_order, source_revision,
    source_security_revision, source_key_revision, source_date_version, target_date_version,
    target_revision, target_type, external, value, present, suppressed, recorded_transaction_id, erasure_roles
  )
  SELECT input.route, subject_id, ctx, property, filter_value, order_key, target_subject_id, character_target,
    statement_id, slot_id, relation, source_type, source_order_key, outbound_order, source_revision,
    source_security_revision, key_revision, COALESCE(source_date_version,-1), COALESCE(target_date_version,-1),
    target_revision, target_type, external, value, present, suppression, transaction_id, COALESCE(erasure_roles, '[]'::jsonb)
  FROM membership CROSS JOIN input WHERE existing_key IS NULL
  RETURNING subject_id, context_id, property, filter_value, (present AND relation)::integer AS delta
), totals AS (
  SELECT subject_id, property, filter_value, sum(delta) AS delta
  FROM (SELECT * FROM updated UNION ALL SELECT * FROM inserted) AS applied
  WHERE context_id = '00000000-0000-8000-8000-000000000000'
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

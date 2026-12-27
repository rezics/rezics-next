-- Only Global links contribute to stored aggregate counts.
WITH input AS NOT MATERIALIZED (SELECT :route::integer AS route), proposed AS MATERIALIZED (
  SELECT change.*, COALESCE(change.context_id, '00000000-0000-8000-8000-000000000000'::uuid) AS ctx,
    COALESCE(change.suppressed, false) AS suppression, :transaction_id::uuid AS transaction_id
  FROM jsonb_to_recordset(:changes::jsonb) AS change(
    erasure_roles jsonb, context_id uuid, suppressed boolean, subject_id uuid, property text, filter_value uuid, order_key text, target_subject_id uuid,
    statement_id uuid, slot_id uuid, relation boolean, source_type text, source_order_key text, outbound_order text,
    source_revision integer, source_security_revision bigint, source_key_revision integer, refresh_keys text,
    source_date_version bigint, target_date_version bigint, target_revision integer, target_type text, external text, value text, present boolean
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
      recorded_transaction_id = c.transaction_id, erasure_roles = c.erasure_roles
  FROM changes AS c CROSS JOIN input
  WHERE c.refresh_keys = 'holder' AND link.present
    AND (link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.statement_id, link.target_subject_id) =
        (input.route, c.subject_id, c.ctx, c.property, c.filter_value, c.statement_id, c.target_subject_id)
    AND link.outbound_order IS NOT DISTINCT FROM c.outbound_order
    AND (link.source_revision, link.source_security_revision, link.suppressed) =
        (c.source_revision, c.source_security_revision, c.suppression)
    AND (COALESCE(c.source_date_version,-1), c.source_key_revision) >
        (link.source_date_version, link.source_key_revision)
), checked AS MATERIALIZED (
  SELECT c.*, old.tid AS old_tid, (old.saved).order_key AS old_order_key, (old.saved).target_subject_id AS old_target_subject_id,
    (old.saved).present AS was_present, old.saved,
    c.refresh_keys IS NULL AS write_membership,
    c.refresh_keys IS NULL AND COALESCE(c.source_key_revision, c.source_revision) >= COALESCE((old.saved).source_key_revision, 0) AS use_source_keys,
    ((old.saved).source_revision IS NULL OR c.target_subject_id <> (old.saved).target_subject_id OR
      c.outbound_order IS DISTINCT FROM (old.saved).outbound_order OR
      (COALESCE(c.target_date_version,-1),c.target_revision) >= ((old.saved).target_date_version,(old.saved).target_revision))
      AS use_target_keys
  FROM changes c CROSS JOIN input
  LEFT JOIN LATERAL (
    SELECT link AS saved, link.ctid AS tid FROM semantic.outbound_link link
    WHERE link.route = input.route AND link.subject_id = c.subject_id AND link.context_id = c.ctx AND link.property = c.property
      AND link.filter_value = c.filter_value AND link.statement_id = c.statement_id
    ORDER BY link.source_revision DESC, link.source_security_revision DESC, link.present DESC, link.target_date_version DESC, link.target_revision DESC
    LIMIT 1
  ) old ON true
  WHERE (c.refresh_keys IS NULL AND
    ((old.saved).source_revision IS NULL OR
      (c.source_revision, c.source_security_revision) >= ((old.saved).source_revision, (old.saved).source_security_revision)))
    OR (c.refresh_keys = 'target' AND (old.saved).present AND c.target_subject_id = (old.saved).target_subject_id
      AND c.outbound_order IS NOT DISTINCT FROM (old.saved).outbound_order
      AND (c.source_revision, c.source_security_revision, c.suppression) =
          ((old.saved).source_revision, (old.saved).source_security_revision, (old.saved).suppressed)
      AND (COALESCE(c.target_date_version,-1), c.target_revision) >
          ((old.saved).target_date_version, (old.saved).target_revision))
), resulting AS MATERIALIZED (
  SELECT subject_id, ctx, property, filter_value, target_subject_id, statement_id, outbound_order,
    CASE WHEN write_membership THEN slot_id ELSE (saved).slot_id END AS slot_id,
    CASE WHEN write_membership THEN relation ELSE (saved).relation END AS relation,
    CASE WHEN use_target_keys OR (write_membership AND outbound_order = 'position')
      THEN order_key ELSE (saved).order_key END AS order_key,
    CASE WHEN use_target_keys THEN target_revision ELSE (saved).target_revision END AS target_revision,
    CASE WHEN use_target_keys THEN target_type ELSE (saved).target_type END AS target_type,
    CASE WHEN use_source_keys THEN source_type ELSE (saved).source_type END AS source_type,
    CASE WHEN write_membership AND outbound_order='date' THEN
        CASE WHEN outbound_order IS DISTINCT FROM (saved).outbound_order OR
                  COALESCE(source_date_version,-1) >= COALESCE((saved).source_date_version,-1)
          THEN source_order_key ELSE (saved).source_order_key END
      WHEN use_source_keys THEN source_order_key ELSE (saved).source_order_key END AS source_order_key,
    CASE WHEN write_membership AND outbound_order IS DISTINCT FROM (saved).outbound_order THEN COALESCE(source_date_version,-1)
         WHEN write_membership THEN GREATEST(COALESCE(source_date_version,-1),(saved).source_date_version)
         ELSE (saved).source_date_version END AS holder_date,
    CASE WHEN use_target_keys THEN COALESCE(target_date_version,-1) ELSE (saved).target_date_version END AS target_date,
    CASE WHEN use_source_keys THEN COALESCE(source_key_revision, source_revision) ELSE (saved).source_key_revision END AS key_revision,
    CASE WHEN write_membership THEN source_revision ELSE (saved).source_revision END AS source_revision,
    CASE WHEN write_membership THEN source_security_revision ELSE (saved).source_security_revision END AS source_security_revision,
    CASE WHEN write_membership THEN present ELSE (saved).present END AS present,
    CASE WHEN write_membership THEN suppression ELSE (saved).suppressed END AS suppression,
    CASE WHEN write_membership THEN external ELSE (saved).external END AS external,
    CASE WHEN write_membership THEN value ELSE (saved).value END AS value,
    erasure_roles, transaction_id, old_tid, old_order_key, old_target_subject_id, was_present
  FROM checked
), inactive AS (
  -- The stable-identity probe found the current tuple on this statement's snapshot.
  UPDATE semantic.outbound_link old SET present = false
  FROM resulting c
  WHERE old.ctid = c.old_tid AND c.was_present
    AND (c.old_order_key, c.old_target_subject_id) IS DISTINCT FROM (c.order_key, c.target_subject_id)
  RETURNING old.subject_id
), written AS (
  INSERT INTO semantic.outbound_link (
    route, subject_id, context_id, property, filter_value, order_key, target_subject_id, statement_id, slot_id,
    relation, source_type, source_order_key, outbound_order, source_revision, source_security_revision, source_key_revision,
    source_date_version, target_date_version, target_revision, target_type, external, value,
    present, suppressed, recorded_transaction_id, erasure_roles
  )
  SELECT input.route, subject_id, ctx, property, filter_value, order_key, target_subject_id, statement_id, slot_id,
    relation, source_type, source_order_key, outbound_order, source_revision, source_security_revision, key_revision,
    holder_date, target_date, target_revision, target_type, external, value,
    present, suppression, transaction_id, erasure_roles FROM resulting CROSS JOIN input
  ON CONFLICT (route, subject_id, context_id, property, filter_value, order_key, target_subject_id, statement_id)
  DO UPDATE SET slot_id = EXCLUDED.slot_id, relation = EXCLUDED.relation, source_type = EXCLUDED.source_type,
    source_order_key = EXCLUDED.source_order_key, outbound_order = EXCLUDED.outbound_order,
    source_date_version = EXCLUDED.source_date_version, target_date_version = EXCLUDED.target_date_version,
    source_revision = EXCLUDED.source_revision, source_security_revision = EXCLUDED.source_security_revision,
    source_key_revision = EXCLUDED.source_key_revision, target_revision = EXCLUDED.target_revision,
    target_type = EXCLUDED.target_type, external = EXCLUDED.external, value = EXCLUDED.value,
    present = EXCLUDED.present, suppressed = EXCLUDED.suppressed, recorded_transaction_id = EXCLUDED.recorded_transaction_id, erasure_roles = EXCLUDED.erasure_roles
  RETURNING subject_id
), totals AS (
  SELECT subject_id, property, filter_value, sum(present::integer - COALESCE(was_present, false)::integer) AS delta
  FROM resulting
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

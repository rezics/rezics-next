-- Private operator input for partition-impact.ts. Run only on the selected Main store.
-- The snapshot names one logical home and contains no business keys or payloads.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '500ms';

WITH home AS MATERIALIZED (
  SELECT p.* FROM core.partition p
  WHERE p.partition_no = :'home'::integer AND p.partition_no BETWEEN 0 AND 4095
), consumers AS MATERIALIZED (
  SELECT c.consumer, c.epoch, c.position
  FROM core.consumer_checkpoint c
  WHERE c.partition_no = (SELECT partition_no FROM home)
  ORDER BY c.consumer LIMIT 65
)
SELECT jsonb_build_object(
  'home', p.partition_no, 'observedAtUs', (extract(epoch FROM statement_timestamp()) * 1000000)::bigint::text,
  'node', encode(sha256(convert_to(p.node, 'UTF8')), 'hex'),
  'epoch', p.epoch, 'position', p.position::text, 'state', p.write_state,
  'coverage', coverage.generation, 'coLocated', coverage.ready,
  'installation', i.installation, 'restore', i.restore_generation, 'relay', reset.revision::text,
  'historyPaired', i.source_origin AND i.gap IS NULL AND EXISTS (
    SELECT FROM dbos.workflow_history_control h
    JOIN dbos.workflow_writer_fence_domain d USING (singleton, restore_generation)
    WHERE h.singleton AND (h.installation, h.restore_generation) = (i.installation, i.restore_generation)
      AND h.version = 1 AND h.origin AND NOT h.missed
      AND h.receiver = 'core.work_history_capture(text,text,text,text,text,text,boolean)'::regprocedure
  ),
  'copyDomain', d.domain_id,
  'copyMatches', coalesce(d.state = 'active' AND d.epoch = p.epoch AND d.node = p.node COLLATE "C"
                          AND d.admitted_position <= p.position, false),
  'copyInventory', coalesce(b.covered AND b.sales_covered AND b.work_covered AND b.receipts_covered, false),
  'erasureSource', coalesce(a.initialized AND a.source_epoch = p.epoch AND a.source_owner = p.node COLLATE "C", false),
  'pendingDelivery', EXISTS (SELECT FROM access.main_authority_delivery m WHERE m.partition_no = p.partition_no),
  'pendingLifecycle', EXISTS (SELECT FROM access.main_lifecycle_lag l WHERE l.partition_no = p.partition_no),
  -- Prepared transactions are a separate, instantaneous observation. An unrecognized
  -- name may also own a lock here. Do not expose identifiers or infer a decision.
  'databasePrepared', CASE WHEN current_setting('max_prepared_transactions')::integer <= 256 THEN
    (SELECT count(*) FROM pg_prepared_xacts WHERE database = current_database()) END,
  'truncated', (SELECT count(*) FROM consumers) > 64,
  'consumers', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'name', c.consumer, 'epoch', c.epoch, 'position', c.position::text,
      'missingNext', CASE WHEN c.position < p.position THEN NOT EXISTS (
        SELECT FROM core.outbox o WHERE o.partition_no = p.partition_no
          AND o.position = c.position + 1 AND o.event_seq = 0
      ) ELSE false END
    ) ORDER BY c.consumer)
    FROM (SELECT * FROM consumers ORDER BY consumer LIMIT 64) c
  ), '[]'::jsonb)
)
FROM home p
CROSS JOIN core.partition_coverage coverage
CROSS JOIN core.work_history_installation i
CROSS JOIN core.relay_checkpoint_reset reset
LEFT JOIN access.live_copy_domain d USING (partition_no)
LEFT JOIN access.live_copy_bootstrap b USING (partition_no)
LEFT JOIN access.auth_erasure_source a USING (partition_no)
WHERE coverage.singleton AND i.singleton AND reset.singleton;
ROLLBACK;

-- unbound: one physical installation and its current restore generation. Auth and the private reader use the same pin.
SELECT i.installation::text AS installation, d.restore_generation::text AS generation,
       current_setting('default_transaction_read_only') = 'on' AS reader
FROM core.work_history_installation i
JOIN dbos.workflow_history_control h USING (singleton, installation, restore_generation)
JOIN dbos.workflow_writer_fence_domain d USING (singleton)
WHERE i.singleton AND h.version = 1 AND NOT pg_is_in_recovery()
  AND to_regclass('platform_control.installation') IS NOT NULL
  AND to_regclass('semantic.subject') IS NULL AND to_regclass('public."user"') IS NULL
  AND to_regclass('public.vault_sessions') IS NULL
LIMIT 1;

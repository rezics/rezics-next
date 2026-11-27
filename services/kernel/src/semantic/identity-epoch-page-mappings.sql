-- Collect the exact mapping, source/control homes and selected group entries in one physical snapshot.
WITH source AS MATERIALIZED (
  SELECT s.subject_id, (s.mapping).original, (s.mapping).control_partition, (s.mapping).control_group,
         (s.mapping).epoch::text, (s.mapping).owner_epoch, s.dirty_revision::text, s.captured_revision::text,
         (s.mapping).terminal, (s.mapping).closure_state, (s.mapping).closure_immediate, s.current_target,
         (s.mapping).source_revision::text, (s.mapping).closure_enrollment, (s.mapping).closure_generation,
         (s.mapping).closure_incarnation, (s.mapping).closure_install_transaction,
         (s.mapping).closure_registration_transaction, (s.mapping).closure_export_transaction
  FROM semantic.identity_epoch_mapping_sources($1::uuid[], $2::integer[]) s
), controls AS MATERIALIZED (
  SELECT array_agg(control_partition ORDER BY subject_id) AS homes,
         array_agg(control_group ORDER BY subject_id) AS groups,
         array_agg(original ORDER BY subject_id) AS originals
  FROM source
  WHERE original IS NOT NULL AND control_partition IS NOT NULL AND control_group IS NOT NULL
  HAVING count(*) > 0
), homes AS (
  SELECT unnest($3::integer[]) AS home UNION SELECT unnest(homes) FROM controls
), owners AS (
  SELECT p.partition_no, p.epoch, p.position::text, p.write_state
  FROM homes h JOIN LATERAL (SELECT * FROM core.partition WHERE partition_no=h.home LIMIT 1) p ON true
), points AS (
  SELECT g.partition_no, g.terminal, g.published_epoch::text, g.owner_epoch, g.generation,
         g.closure_state, g.closure_incarnation, g.requested_original, g.directory_state, g.directory_enrollment,
         g.directory_incarnation, g.directory_install, g.directory_export, g.directory_revision::text,
         g.directory_owner, g.registration_transaction, g.redirected, g.pending_job, g.pending_epoch::text
  FROM controls c, LATERAL semantic.identity_epoch_group_points(c.homes,c.groups,c.originals) g
)
SELECT COALESCE((SELECT json_agg(s) FROM source s), '[]'::json) AS sources,
       COALESCE((SELECT json_agg(o) FROM owners o), '[]'::json) AS owners,
       COALESCE((SELECT json_agg(g) FROM points g), '[]'::json) AS groups;

-- Reacquire the ordinary writer's home and shared generation keys without waiting inside a command.
-- The command fence can only spend this exact active position once.
WITH home AS MATERIALIZED (
  SELECT pg_try_advisory_xact_lock(hashtext(:physical_target::text), :partition_no::integer) AS held
), custody AS MATERIALIZED (
  SELECT pg_try_advisory_xact_lock_shared(hashtextextended(:physical_target::text, 0)) AS held
  FROM home WHERE held
), required AS MATERIALIZED (
  SELECT * FROM jsonb_to_recordset(:copies::jsonb) AS r(route integer, source_id uuid, kind text, attempt uuid)
), verified AS MATERIALIZED (
  SELECT c.source_id FROM custody
  JOIN core.partition p ON p.partition_no = :partition_no::integer
  JOIN required r ON r.route / 16 = p.partition_no
  JOIN search.discovery_copy c ON (c.prefix, c.generation) = (:prefix::text, :generation::text::bigint)
    AND (c.route, c.source_id, c.kind) = (r.route, r.source_id, r.kind)
  WHERE custody.held AND p.write_state = 'active' AND p.epoch = :epoch::integer
    AND p.position = :position::text::bigint AND c.position = p.position
    AND p.position > 0 AND NOT c.deleted AND c.revision = 0
    AND ((r.attempt IS NULL AND c.settled) OR
         (c.kind = 'schema:Book' AND NOT c.settled AND c.book_write_attempt = r.attempt))
    AND (c.kind <> 'schema:Book' OR (
      c.book_write_attempt IS NOT NULL AND c.book_withdrawal_position IS NULL
      AND (c.book_write_index_uuid IS NULL OR
        (c.book_write_index_uuid, c.book_write_allocation) = (:index_uuid::text, :incarnation::uuid))))
    AND NOT EXISTS (
      SELECT FROM search.identity_writer w
      WHERE (w.partition_no, w.physical_target, w.original_id) = (p.partition_no, :physical_target::text, c.source_id)
        AND (w.writer_token IS NOT NULL OR w.closed_job IS NOT NULL)
    )
    AND NOT EXISTS (
      SELECT FROM search.identity_writer_gate gate
      WHERE (gate.partition_no, gate.physical_target) = (p.partition_no, :physical_target::text)
        AND (gate.closed_token IS NOT NULL OR
          (gate.owner_epoch, gate.incarnation, gate.consumer, gate.write_alias) IS DISTINCT FROM
          (p.epoch, :index_uuid::text, :consumer::text, :physical_target::text || '-write'))
    )
  ORDER BY c.route, c.source_id, c.kind
  FOR UPDATE OF p FOR SHARE OF c
)
SELECT EXISTS (
  SELECT FROM required HAVING count(*) > 0 AND count(*) = (SELECT count(*) FROM verified)
) AND EXISTS (
  -- Check the physical allocation independently of the work home's rows.
  SELECT FROM search.discovery_generation
  WHERE partition_no = 0 AND prefix = :prefix::text AND generation = :generation::text::bigint
    AND state = 'active' AND index_uuid = :index_uuid::text AND incarnation = :incarnation::uuid
  FOR SHARE
) AS admitted;

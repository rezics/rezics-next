-- Reclamation can remove a retired directory row or its native receipt without advancing a live title revision.
WITH partitions AS MATERIALIZED (
  SELECT p.partition_no AS "partitionNo", p.node, p.write_state AS "writeState",
         p.moved_to AS "movedTo", p.epoch, p.position, r.revision::text
  FROM core.partition p
  LEFT JOIN semantic.title_input_home_revision r USING (partition_no)
  WHERE p.partition_no = ANY($1::int[])
), confirmation AS (
  SELECT NOT EXISTS (
    SELECT FROM jsonb_to_recordset($2::jsonb) h(home int, epoch int, revision text)
    LEFT JOIN partitions p ON p."partitionNo" = h.home
    WHERE p.revision IS DISTINCT FROM h.revision OR p.epoch IS DISTINCT FROM h.epoch
       OR p."writeState" IS DISTINCT FROM 'active'
  ) AND NOT EXISTS (
    SELECT FROM jsonb_to_recordset($3::jsonb) d(home int, generation uuid, original uuid, state text, registration uuid)
    LEFT JOIN LATERAL (
      SELECT closure_state, closure_registration_transaction, closure_registration_xid
      FROM semantic.identity_epoch_original
      WHERE (partition_no, generation, original) = (d.home, d.generation, d.original) LIMIT 1
    ) o ON true
    LEFT JOIN LATERAL (
      SELECT transaction_id FROM semantic.identity_epoch_native_commit
      WHERE (partition_no, transaction_id) = (d.home, o.closure_registration_transaction)
        AND xmin::text = o.closure_registration_xid LIMIT 1
    ) n ON true
    WHERE o.closure_state IS DISTINCT FROM d.state OR n.transaction_id IS DISTINCT FROM d.registration
  ) AS same
)
SELECT p.*, (SELECT same FROM confirmation) AS same,
  (SELECT core.subject_retention_store_v1() || '/' || restore_generation::text
   FROM dbos.workflow_writer_fence_domain WHERE singleton) AS lineage
FROM partitions p;

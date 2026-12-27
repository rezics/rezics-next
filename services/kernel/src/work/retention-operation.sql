-- Only the already selected author-erasure IDs enter this owner handoff.
-- The immutable Content binding, not the ID suffix, identifies the source.
WITH requested AS MATERIALIZED (
  SELECT id, right(id,36)::uuid AS operation_id FROM unnest(:ids::text[]) AS input(id)
), locked AS MATERIALIZED (
  SELECT o.route,o.operation_id,o.native_workflow_id AS id,o.terminal_proof,
         s.status,d.restore_generation
  FROM requested i
  JOIN content.operation o ON o.route=get_byte(uuid_send(i.operation_id),10)*256+get_byte(uuid_send(i.operation_id),11)
    AND o.operation_id=i.operation_id AND o.native_workflow_id=i.id
  JOIN core.partition p ON p.partition_no=o.source_partition
  JOIN dbos.workflow_status s ON s.workflow_uuid=i.id
  JOIN dbos.workflow_writer_fences f ON f.workflow_uuid=i.id
  CROSS JOIN dbos.workflow_writer_fence_domain d
  WHERE d.singleton AND p.write_state='active' AND p.moved_to IS NULL
    AND (p.epoch>o.source_epoch OR (p.epoch=o.source_epoch AND p.position>=o.source_position))
    AND s.application_name=:application_name::text AND s.application_name='rezics-kernel'
    AND s.name='content.authorErase' AND s.completed_at<:completed_before::bigint
    AND s.status IN ('SUCCESS','ERROR','CANCELLED','MAX_RECOVERY_ATTEMPTS_EXCEEDED')
  ORDER BY i.id
  FOR SHARE OF d,p FOR UPDATE OF o,s,f
), fresh AS MATERIALIZED (
  SELECT * FROM locked WHERE terminal_proof IS NULL
), closed AS MATERIALIZED (
  -- SDK's own permanent owner-token revocation, in the same transaction as
  -- the status lock and proof. A replay after COMMIT uses the receipt below.
  SELECT i.route,i.operation_id,i.id,jsonb_build_object(
    'status',i.status,'domain',i.restore_generation,'closure',f.closure_id,'closedAt',f.closed_at::text
  ) AS proof
  FROM fresh i CROSS JOIN LATERAL (
    SELECT * FROM dbos.retire_workflow_writers(i.id) LIMIT 1
  ) f
  WHERE f.workflow_uuid=i.id AND f.generation=2
), recorded AS (
  UPDATE content.operation o SET terminal_proof=c.proof
  FROM closed c
  WHERE (o.route,o.operation_id,o.native_workflow_id)=(c.route,c.operation_id,c.id)
    AND o.terminal_proof IS NULL
  RETURNING o.native_workflow_id AS id
)
SELECT id FROM recorded
UNION ALL
SELECT id FROM locked WHERE terminal_proof IS NOT NULL AND content.operation_terminal(id,terminal_proof,true);

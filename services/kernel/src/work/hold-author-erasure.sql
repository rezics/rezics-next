-- Never learn an owner token from the row. Compare the executing attempt's
-- token on the command connection and keep all locks until that command ends.
SELECT d.restore_generation
FROM dbos.workflow_writer_fence_domain d
JOIN dbos.workflow_status s ON s.workflow_uuid=:workflow_id::text
JOIN dbos.workflow_writer_fences f ON f.workflow_uuid=s.workflow_uuid
WHERE d.singleton AND s.application_name=:application::text AND s.name='content.authorErase'
  AND s.status='PENDING' AND s.owner_xid=:owner_xid::text
  AND f.generation=1 AND f.closed_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM dbos.operation_outputs x
                  WHERE x.workflow_uuid=s.workflow_uuid AND x.function_id=:step_id::integer)
LIMIT 1 FOR SHARE OF d,s,f;

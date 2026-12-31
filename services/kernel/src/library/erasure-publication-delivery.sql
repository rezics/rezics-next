-- Discovery installs a position pin on each home before reading the
-- generation. Require the real current retention cut (legacy unconfigured
-- installations return true from subject_cleanup_allowed_v1 alone).
SELECT c.consumer,c.workflow_id AS "workflowId",c.state,c.coordinate_only AS "coordinateOnly"
FROM core.history_event_consumer c
JOIN core.consumer_checkpoint k ON k.partition_no=c.partition_no AND k.consumer='effects'
  AND k.epoch=:epoch::integer AND k.position>=c.position
WHERE (c.partition_no,c.position,c.event_seq)=(:partition_no::integer,:position::text::bigint,:event_seq::integer)
  AND (NOT :discovery::boolean OR EXISTS (
    SELECT FROM core.subject_retention_domain d
    WHERE d.singleton AND d.registration_generation IS NOT NULL AND d.restore_generation IS NOT NULL
      AND NOT d.fenced AND core.subject_cleanup_allowed_v1(c.partition_no,k.epoch,c.position,'command')
    FOR SHARE OF d
  ))
ORDER BY c.consumer LIMIT 3 FOR SHARE OF c,k;

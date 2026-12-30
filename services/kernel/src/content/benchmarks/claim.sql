UPDATE content.benchmark_entry e SET
  state=CASE WHEN e.state='pending' THEN 'running' ELSE 'failed' END,started_at=now()
FROM content.benchmark_version v
WHERE v.deleted_at IS NULL AND e.deleted_at IS NULL AND e.version_id=v.id AND v.route=:route AND e.version_id=:version AND e.id=:id
 AND (e.state='pending' OR (e.state='running' AND e.started_at<now()-interval '5 minutes'))
RETURNING e.state,e.author_id,e.payload,v.info,v.tasks -> e.task AS task,v.owner_id;

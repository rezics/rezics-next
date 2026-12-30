SELECT v.id,v.owner_id,v.info,v.created_at,a.handle,jsonb_array_length(v.tasks) AS task_count,
  ARRAY(SELECT task->>'workId' FROM jsonb_array_elements(v.tasks) AS task WHERE task->>'workId' IS NOT NULL) AS works
FROM content.benchmark_version v
JOIN access.account a ON a.route=v.route AND a.account_id=v.owner_id AND a.state='active' AND NOT a.authn_fenced
WHERE v.deleted_at IS NULL AND (v.public OR v.owner_id=:viewer::nullable(uuid)) AND v.id<:before::uuid
  AND (:subject::nullable(uuid) IS NULL OR v.subject_id=:subject::nullable(uuid))
  AND (:release::nullable(uuid) IS NULL OR EXISTS (
    SELECT 1 FROM content.benchmark_entry e
    JOIN access.account u ON u.account_id=e.author_id AND u.route=get_byte(uuid_send(e.author_id),10)*256+get_byte(uuid_send(e.author_id),11)
    WHERE e.deleted_at IS NULL AND e.version_id=v.id AND e.release_id=:release::nullable(uuid) AND e.state='ready' AND e.opponent_id IS NULL
      AND u.state='active' AND NOT u.authn_fenced
  ))
ORDER BY v.id DESC LIMIT 13;

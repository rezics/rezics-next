SELECT r.task,r.target_id,r.value,count(*)::integer AS n,
 bool_or(r.account_id=:viewer::nullable(uuid)) AS mine
FROM content.benchmark_response r
JOIN access.account a ON a.account_id=r.account_id AND a.route=get_byte(uuid_send(r.account_id),10)*256+get_byte(uuid_send(r.account_id),11)
WHERE r.version_id=:version AND a.state='active' AND NOT a.authn_fenced
  AND (r.target_id=r.version_id OR EXISTS (
    SELECT 1 FROM content.benchmark_entry e
    WHERE e.version_id=r.version_id AND e.id=r.target_id AND e.deleted_at IS NULL
  ))
GROUP BY r.task,r.target_id,r.value;

SELECT e.id,e.task,e.created_at,e.author_id,e.state,e.release_id,e.opponent_id,e.summary
FROM content.benchmark_entry e
JOIN access.account a ON a.account_id=e.author_id AND a.route=get_byte(uuid_send(e.author_id),10)*256+get_byte(uuid_send(e.author_id),11)
WHERE e.deleted_at IS NULL AND e.version_id=:version AND a.state='active' AND NOT a.authn_fenced
 AND (e.state='ready' OR e.author_id=:viewer::nullable(uuid))
ORDER BY e.id DESC LIMIT 1024;

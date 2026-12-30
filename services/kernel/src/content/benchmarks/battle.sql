SELECT e.task,e.payload,e.release_id,e.opponent_id FROM content.benchmark_entry e
JOIN access.account a ON a.account_id=e.author_id AND a.route=get_byte(uuid_send(e.author_id),10)*256+get_byte(uuid_send(e.author_id),11)
WHERE e.deleted_at IS NULL AND e.version_id=:version AND e.id=:id AND e.opponent_id IS NOT NULL AND e.state='ready'
  AND (e.author_id<>:voter OR e.summary->>'blind'='true') AND a.state='active' AND NOT a.authn_fenced;

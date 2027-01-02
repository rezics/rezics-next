SELECT notice_id, created_at::text AS created_at, acknowledged_at IS NULL AS pending
FROM content.notice
WHERE route = :route::integer AND recipient_id = :recipient_id::uuid AND notice_id = :notice_id::uuid
LIMIT 1
FOR NO KEY UPDATE;

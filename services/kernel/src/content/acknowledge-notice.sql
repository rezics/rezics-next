UPDATE content.notice
SET acknowledged_at = :acknowledged_at::timestamptz
WHERE route = :route::integer AND recipient_id = :recipient_id::uuid AND notice_id = :notice_id::uuid
  AND acknowledged_at IS NULL;

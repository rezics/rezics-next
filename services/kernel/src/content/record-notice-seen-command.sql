INSERT INTO content.notice_seen_command (route, account_id, operation, receipt_key, notice_id, created_at)
VALUES (:route::integer, :account_id::uuid, :operation::text, :receipt_key::text, :notice_id::uuid, :created_at::timestamptz);

WITH page AS MATERIALIZED (
  SELECT route, account_id, operation, receipt_key
  FROM content.notice_seen_command
  WHERE route = :route::integer AND created_at < :cutoff::timestamptz
  ORDER BY created_at, account_id, operation, receipt_key
  LIMIT :limit::integer
  FOR UPDATE
)
DELETE FROM content.notice_seen_command AS receipt
USING page
WHERE (receipt.route, receipt.account_id, receipt.operation, receipt.receipt_key)
    = (page.route, page.account_id, page.operation, page.receipt_key)
RETURNING receipt.notice_id;

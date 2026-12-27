WITH page AS MATERIALIZED (
  SELECT notice_id
  FROM content.notice
  WHERE route = :route::integer AND recipient_id = :account_id::uuid
  ORDER BY created_at DESC, notice_id DESC
  LIMIT 1000
  FOR UPDATE
)
DELETE FROM content.notice AS notice
WHERE notice.route = :route::integer
  AND notice.notice_id = ANY(ARRAY(SELECT page.notice_id FROM page))
RETURNING notice.notice_id;

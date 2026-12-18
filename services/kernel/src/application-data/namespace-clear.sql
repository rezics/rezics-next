WITH owner AS (
  SELECT :route::integer AS route, :account_id::uuid AS account_id, :app::text AS app
), removed AS (
  DELETE FROM application_data.record r USING owner o
  WHERE r.route=o.route AND r.account_id=o.account_id AND r.app=o.app
)
UPDATE application_data.namespace n
SET generation=n.generation+1, change_no=0, record_count=0, used_bytes=0
FROM owner o
WHERE n.route=o.route AND n.account_id=o.account_id AND n.app=o.app;

WITH removed AS (
  DELETE FROM content.page_team
  WHERE route=:route::integer AND page_id=:page_id::uuid AND account_id=:account::uuid AND role<>'owner'
  RETURNING route,page_id
)
UPDATE content.page p SET updated_at=:at::text::timestamptz, version_id=:version::uuid
FROM removed WHERE p.route=removed.route AND p.page_id=removed.page_id;

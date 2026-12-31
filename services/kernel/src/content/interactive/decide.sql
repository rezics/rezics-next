WITH changed AS (
  UPDATE content.interactive_submission
  SET state=:state::text, version=version+1, reason=:reason::nullable(text),
      reviewer_id=:reviewer::nullable(uuid), updated_at=:at::timestamptz
  WHERE route=:route::integer AND approval_id=:approval::uuid
    AND version=:expected::integer AND state=:previous::text
  RETURNING route,approval_id,package_version_id,version,reviewer_id,reason,state
), released AS (
  UPDATE content.interactive_package p
  SET expires_at=:at::timestamptz+interval '24 hours'
  FROM changed s WHERE p.route=s.route AND p.package_version_id=s.package_version_id
    AND s.state IN ('rejected','withdrawn') AND p.post_id IS NULL
)
INSERT INTO content.interactive_decision
  (route,approval_id,version,reviewer_id,reason,decision,decided_at)
SELECT route,approval_id,version,reviewer_id,reason,:decision::text,:at::timestamptz
FROM changed;

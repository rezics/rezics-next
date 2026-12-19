INSERT INTO content.report_assignment (route, account_id, report_id, revision, active)
VALUES (:route::integer, :account_id::uuid, :report_id::uuid, :revision::bigint, :active::boolean)
ON CONFLICT (route, account_id, report_id) DO UPDATE
SET revision = excluded.revision, active = excluded.active
WHERE content.report_assignment.revision < excluded.revision
RETURNING report_id;

-- Retire before clearing the source. An old relay already in flight can
-- neither replace this exact revision nor roll back a subsequent acceptance.
INSERT INTO content.report_assignment AS a (route,account_id,report_id,revision,active)
SELECT :peer_route::integer,t.offered_to,t.report_id,t.revision,false
FROM content.report_triage t
WHERE t.route=:route::integer AND t.report_id=:report_id::uuid AND t.revision=:revision::integer
  AND t.assignee_id=:account_id::uuid AND t.offered_to=:peer::uuid
ON CONFLICT (route,account_id,report_id) DO UPDATE SET revision=excluded.revision,active=false
WHERE a.revision<excluded.revision OR (a.revision=excluded.revision AND a.active)
RETURNING report_id;

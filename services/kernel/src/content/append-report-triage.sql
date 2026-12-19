INSERT INTO content.report_triage
  (route, report_id, revision, actor_id, changed_at, assignee_id, offered_to, urgent, note)
VALUES
  (:route::integer, :report_id::uuid, :revision::integer, :actor_id::uuid, :changed_at::timestamptz,
   :assignee_id::nullable(uuid), :offered_to::nullable(uuid), :urgent::boolean, :note::nullable(text))
ON CONFLICT DO NOTHING RETURNING report_id;

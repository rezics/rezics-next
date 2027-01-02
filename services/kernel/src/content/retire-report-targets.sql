UPDATE content.report_target AS target
SET pending = false
FROM unnest(:report_routes::integer[], :report_ids::uuid[]) AS terminal(route, id)
WHERE target.route = :route::integer AND target.target_kind = :target_kind::text AND target.target_id = :target_id::uuid
  AND target.pending AND target.report_route = terminal.route AND target.report_id = terminal.id;

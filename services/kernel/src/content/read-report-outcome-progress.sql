SELECT done FROM content.report_outcome_work
WHERE route = :route::integer AND decision_id = :decision_id::uuid;

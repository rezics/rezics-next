-- Negative one means the account's task locator, zero the resolution, and a
-- positive revision the matching collaboration record. Every arm shrinks.
SELECT route,report_id,revision,peer FROM (
  (SELECT route,report_id,-1 AS revision,NULL::uuid AS peer FROM content.report_assignment
   WHERE route=:route::integer AND account_id=:account_id::uuid
   ORDER BY report_id LIMIT :size::integer)
  UNION
  (SELECT route,report_id,0 AS revision,NULL::uuid AS peer FROM content.report
   WHERE resolved_by=:account_id::uuid ORDER BY route,report_id LIMIT :size::integer)
  UNION
  (SELECT route,report_id,revision,CASE WHEN assignee_id=:account_id::uuid THEN offered_to END AS peer
   FROM content.report_triage WHERE actor_id=:account_id::uuid
   ORDER BY route,report_id,revision LIMIT :size::integer)
  UNION
  (SELECT route,report_id,revision,offered_to AS peer FROM content.report_triage
   WHERE assignee_id=:account_id::uuid ORDER BY route,report_id,revision LIMIT :size::integer)
  UNION
  (SELECT route,report_id,revision,NULL::uuid AS peer FROM content.report_triage
   WHERE offered_to=:account_id::uuid ORDER BY route,report_id,revision LIMIT :size::integer)
) roles ORDER BY route,report_id,revision LIMIT :size::integer;

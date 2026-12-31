INSERT INTO content.report_outcome_work
  (route, decision_id, after_at, after_id, done, continuation_id, subject_id, decided_at)
VALUES (:route::integer, :decision_id::uuid, :after_at::timestamptz, :after_id::uuid,
        :done::boolean, :next_id::nullable(uuid), :subject_id::nullable(uuid), :decided_at::timestamptz)
ON CONFLICT (route, decision_id) DO UPDATE
SET after_at = EXCLUDED.after_at, after_id = EXCLUDED.after_id,
    done = EXCLUDED.done, continuation_id = EXCLUDED.continuation_id
WHERE report_outcome_work.continuation_id = :prior_id::nullable(uuid)
  AND NOT report_outcome_work.done
  AND (EXCLUDED.after_at, EXCLUDED.after_id) <= (report_outcome_work.after_at, report_outcome_work.after_id)
RETURNING decision_id;

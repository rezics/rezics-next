-- migrate:up
ALTER TABLE content.report DROP CONSTRAINT report_outcome_shape;
ALTER TABLE content.report ADD CONSTRAINT report_outcome_shape CHECK (
  (outcome IS NULL AND resolved_at IS NULL AND resolved_by IS NULL AND decision_id IS NULL)
  OR (outcome IS NOT NULL AND resolved_at IS NOT NULL AND (
    (outcome = 'actioned' AND (
      (target_kind = 'subject' AND decision_id IS NULL)
      OR (target_kind <> 'subject' AND decision_id IS NOT NULL)
    ))
    OR (outcome = 'dismissed' AND decision_id IS NULL AND resolved_by IS NOT NULL)
    OR (outcome = 'withdrawn' AND decision_id IS NULL AND resolved_by IS NULL
      AND (reporter_account_id IS NOT NULL OR reporter_erased))
  ))
);

-- migrate:down
ALTER TABLE content.report DROP CONSTRAINT report_outcome_shape;
ALTER TABLE content.report ADD CONSTRAINT report_outcome_shape CHECK (
  (outcome IS NULL AND resolved_at IS NULL AND resolved_by IS NULL AND decision_id IS NULL)
  OR (outcome IS NOT NULL AND outcome IN ('actioned', 'dismissed') AND resolved_at IS NOT NULL AND (
    (outcome = 'actioned' AND (
      (target_kind = 'subject' AND decision_id IS NULL)
      OR (target_kind <> 'subject' AND decision_id IS NOT NULL)
    ))
    OR (outcome = 'dismissed' AND decision_id IS NULL AND resolved_by IS NOT NULL)
  ))
);

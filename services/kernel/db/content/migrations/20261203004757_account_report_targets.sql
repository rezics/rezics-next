-- migrate:up
ALTER TABLE content.report
  DROP CONSTRAINT report_target_kind_check,
  ADD CONSTRAINT report_target_kind_check
    CHECK (target_kind IN ('board', 'thread', 'post', 'subject', 'space', 'realm', 'account'));
ALTER TABLE content.report_target
  DROP CONSTRAINT report_target_target_kind_check,
  ADD CONSTRAINT report_target_target_kind_check
    CHECK (target_kind IN ('board', 'thread', 'post', 'subject', 'space', 'realm', 'account'));
ALTER TABLE content.catalogue_report_candidate
  DROP CONSTRAINT catalogue_report_candidate_target_kind_check,
  ADD CONSTRAINT catalogue_report_candidate_target_kind_check
    CHECK (target_kind IN ('subject', 'space', 'realm', 'account'));

-- migrate:down
ALTER TABLE content.catalogue_report_candidate
  DROP CONSTRAINT catalogue_report_candidate_target_kind_check,
  ADD CONSTRAINT catalogue_report_candidate_target_kind_check
    CHECK (target_kind IN ('subject', 'space', 'realm'));
ALTER TABLE content.report_target
  DROP CONSTRAINT report_target_target_kind_check,
  ADD CONSTRAINT report_target_target_kind_check
    CHECK (target_kind IN ('board', 'thread', 'post', 'subject', 'space', 'realm'));
ALTER TABLE content.report
  DROP CONSTRAINT report_target_kind_check,
  ADD CONSTRAINT report_target_kind_check
    CHECK (target_kind IN ('board', 'thread', 'post', 'subject', 'space', 'realm'));

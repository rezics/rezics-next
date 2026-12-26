-- migrate:up
ALTER TABLE content.hosted_version_revision
  ADD COLUMN gamebook_entry_id uuid,
  ADD CONSTRAINT hosted_version_revision_gamebook CHECK (
    gamebook_entry_id IS NULL OR
    (revision_kind = 'publication' AND route = get_byte(uuid_send(gamebook_entry_id),10) * 256 + get_byte(uuid_send(gamebook_entry_id),11))
  );

-- Only private Gamebook preparations have a validation frontier. A sealed
-- stage must have exhausted it before it can become a release candidate.
ALTER TABLE content.hosted_publication_staging
  ADD COLUMN gamebook_entry_id uuid,
  ADD COLUMN gamebook_frontier bigint,
  ADD CONSTRAINT hosted_publication_staging_gamebook CHECK (
    (gamebook_entry_id IS NULL OR route = get_byte(uuid_send(gamebook_entry_id),10) * 256 + get_byte(uuid_send(gamebook_entry_id),11))
    AND (gamebook_frontier IS NULL OR (gamebook_frontier >= -1 AND gamebook_entry_id IS NOT NULL AND status <> 'sealed'))
  );
ALTER TABLE content.hosted_publication_staging_step
  DROP CONSTRAINT hosted_publication_staging_step_phase_check,
  ADD CONSTRAINT hosted_publication_staging_step_phase_check
    CHECK (phase IN ('whole','selection','closure','candidate_begin','candidate_page','exhausted','terminal','language_targets','gamebook'));

-- migrate:down
ALTER TABLE content.hosted_publication_staging_step
  DROP CONSTRAINT hosted_publication_staging_step_phase_check,
  ADD CONSTRAINT hosted_publication_staging_step_phase_check
    CHECK (phase IN ('whole','selection','closure','candidate_begin','candidate_page','exhausted','terminal','language_targets'));
ALTER TABLE content.hosted_publication_staging DROP COLUMN gamebook_entry_id, DROP COLUMN gamebook_frontier;
ALTER TABLE content.hosted_version_revision DROP COLUMN gamebook_entry_id;

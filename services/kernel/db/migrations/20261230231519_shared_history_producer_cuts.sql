-- migrate:up
-- Producer identifiers are exact native names. Do not case-fold or translate
-- historical command names such as context:delete and library.collectionBulk.target.
ALTER TABLE core.history_family_enrollment
  DROP CONSTRAINT history_family_enrollment_producer_check,
  ADD CONSTRAINT history_family_enrollment_producer_check CHECK (producer ~ '^[a-z][A-Za-z0-9_.:-]{0,95}$');

-- migrate:down
ALTER TABLE core.history_family_enrollment
  DROP CONSTRAINT history_family_enrollment_producer_check,
  ADD CONSTRAINT history_family_enrollment_producer_check CHECK (producer ~ '^[a-z][a-z0-9_.-]{0,95}$');

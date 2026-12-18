-- migrate:up
ALTER TABLE commerce.checkout_creation_attempt
  DROP CONSTRAINT checkout_creation_attempt_api_version_check,
  ADD CONSTRAINT checkout_creation_attempt_api_version_check
    CHECK (api_version IS NULL OR api_version IN ('2026-09-30.endive', '2026-10-28.endive', '2026-12-16.endive'));

-- migrate:down
-- Keep every accepted date so a rollback preserves immutable request evidence.

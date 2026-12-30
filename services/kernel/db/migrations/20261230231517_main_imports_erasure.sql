-- migrate:up
-- History writes next_run when a complete Imports certificate is issued or
-- invalidated. Only the Imports owner schedules delivery of a complete one.
CREATE INDEX history_imports_erasure_due ON core.history_family_coverage (next_run, account_route, account_id)
WHERE family = 'imports' AND phase = 'complete';

-- migrate:down
DROP INDEX core.history_imports_erasure_due;

-- migrate:up
-- Existing signals stay outside the optional classifier's queue.
ALTER TABLE content.publication_frequency_signal
    ADD COLUMN assessment_due_at timestamptz,
    ADD COLUMN assessment_attempt smallint NOT NULL DEFAULT 0;

CREATE INDEX publication_frequency_assessment_due_idx
    ON content.publication_frequency_signal (assessment_due_at, route, board_id, signal_id)
    WHERE assessment_due_at IS NOT NULL;

-- migrate:down
DROP INDEX content.publication_frequency_assessment_due_idx;
ALTER TABLE content.publication_frequency_signal
    DROP COLUMN assessment_due_at,
    DROP COLUMN assessment_attempt;

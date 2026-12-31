-- migrate:up
-- Existing inventory has no native delivery obligation. Only a new insert can start one.
ALTER TABLE content.feed_activity
    ADD COLUMN fanout_state text,
    ADD COLUMN fanout_due_at timestamptz,
    ADD COLUMN fanout_ticket uuid,
    ADD COLUMN fanout_attempts integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT feed_activity_fanout_check CHECK (
        fanout_attempts >= 0
        AND CASE WHEN fanout_state = 'pending' THEN
            fanout_due_at IS NOT NULL AND fanout_ticket IS NOT NULL
        ELSE
            fanout_due_at IS NULL AND fanout_ticket IS NULL
            AND CASE WHEN fanout_state = 'failed' THEN fanout_attempts > 0
                     ELSE (fanout_state IS NULL OR fanout_state = 'done') AND fanout_attempts = 0 END
        END
    );

CREATE UNIQUE INDEX feed_activity_fanout_due ON content.feed_activity (fanout_due_at, fanout_ticket)
    WHERE fanout_due_at IS NOT NULL;

-- migrate:down
DROP INDEX content.feed_activity_fanout_due;
ALTER TABLE content.feed_activity
    DROP CONSTRAINT feed_activity_fanout_check,
    DROP COLUMN fanout_attempts,
    DROP COLUMN fanout_ticket,
    DROP COLUMN fanout_due_at,
    DROP COLUMN fanout_state;

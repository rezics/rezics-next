-- migrate:up
-- A single UTC minute slot replaces the SDK cron. Venue due keys remain
-- authoritative when a process stops between admission and evaluation.
CREATE TABLE openings.evaluation_schedule (
    route integer PRIMARY KEY CHECK (route = 0),
    claimed_at timestamp with time zone NOT NULL
);

-- migrate:down
DROP TABLE openings.evaluation_schedule;

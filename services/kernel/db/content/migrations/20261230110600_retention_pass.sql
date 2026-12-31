-- migrate:up
-- One resumable index walk per family. Its high water and route witnesses
-- contain no object identifiers and never grow with the number of schedules.
CREATE TABLE content.retention_pass (
    family text PRIMARY KEY CHECK (family IN ('collect','notice','hosted')),
    version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
    cutoff timestamptz,
    frontier jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(frontier) = 'object'),
    CHECK (cutoff IS NOT NULL OR frontier = '{}')
);

-- migrate:down
DROP TABLE content.retention_pass;

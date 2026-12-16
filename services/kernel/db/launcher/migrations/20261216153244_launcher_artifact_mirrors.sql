-- migrate:up
-- Platform-specific native builds keep their own ordered mirrors in artifacts.
ALTER TABLE launcher.release
    ADD COLUMN artifact_mirrors jsonb,
    ADD CONSTRAINT release_artifact_mirrors_check CHECK (
        artifact_mirrors IS NULL OR (
            artifact_url IS NOT NULL AND extension IS NULL
            AND jsonb_typeof(artifact_mirrors) = 'array'
            AND jsonb_array_length(artifact_mirrors) BETWEEN 1 AND 4
        )
    );

-- migrate:down
ALTER TABLE launcher.release DROP COLUMN artifact_mirrors;

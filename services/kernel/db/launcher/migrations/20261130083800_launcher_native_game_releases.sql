-- migrate:up
ALTER TABLE launcher.package
    DROP CONSTRAINT package_kind_check,
    ADD CONSTRAINT package_kind_check CHECK (kind IN ('overlay-panel', 'minecraft-mod', 'native-game'));

ALTER TABLE launcher.release
    ALTER COLUMN artifact_url DROP NOT NULL,
    ALTER COLUMN artifact_size DROP NOT NULL,
    ALTER COLUMN artifact_sha256 DROP NOT NULL,
    ADD COLUMN provenance jsonb,
    ADD COLUMN artifacts jsonb,
    ADD CONSTRAINT release_artifact_kind_check CHECK (
        CASE compatibility->>'kind'
            WHEN 'native-game' THEN
                artifact_url IS NULL AND artifact_size IS NULL AND artifact_sha256 IS NULL
                AND provenance IS NOT NULL AND jsonb_typeof(provenance) = 'object'
                AND CASE jsonb_typeof(artifacts)
                    WHEN 'array' THEN jsonb_array_length(artifacts) BETWEEN 1 AND 4
                    ELSE false
                END
                AND requirements = '[]'::jsonb
            ELSE
                artifact_url IS NOT NULL AND artifact_size IS NOT NULL AND artifact_sha256 IS NOT NULL
                AND provenance IS NULL AND artifacts IS NULL
        END
    );

-- migrate:down
ALTER TABLE launcher.release
    DROP CONSTRAINT release_artifact_kind_check,
    ALTER COLUMN artifact_url SET NOT NULL,
    ALTER COLUMN artifact_size SET NOT NULL,
    ALTER COLUMN artifact_sha256 SET NOT NULL,
    DROP COLUMN provenance,
    DROP COLUMN artifacts;

ALTER TABLE launcher.package
    DROP CONSTRAINT package_kind_check,
    ADD CONSTRAINT package_kind_check CHECK (kind IN ('overlay-panel', 'minecraft-mod'));

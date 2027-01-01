-- unbound: one Global immutable release insert. Only native games can reuse a display version.
INSERT INTO launcher.release (
    package_id, id, version, compatibility, artifact_url, artifact_size, artifact_sha256, requirements, published_at,
    provenance, artifacts, extension, artifact_mirrors, channel, changes
)
VALUES (
    :package_id, :id, :version, :compatibility::text::jsonb, :artifact_url, :artifact_size,
    :artifact_sha256, :requirements::text::jsonb, :published_at::timestamptz, NULLIF(:provenance, 'null'::jsonb),
    NULLIF(:artifacts, 'null'::jsonb), NULLIF(:extension, 'null'::jsonb), NULLIF(:artifact_mirrors, 'null'::jsonb),
    :channel::nullable(text), :changes::nullable(text)
)
ON CONFLICT DO NOTHING
RETURNING id;

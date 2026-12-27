-- Retraction records the candidate release. Preserve the Subject's own
-- release even when it differs and read the revision from history then.
UPDATE semantic.subject
SET security_revision = security_revision + 1,
    current_revision = CASE WHEN current_release = :release::text THEN current_revision + 1 END
WHERE route = :route::integer AND subject_id = :subject_id::uuid AND security_revision = :expected_security_revision::bigint
RETURNING security_revision::text AS security_revision;

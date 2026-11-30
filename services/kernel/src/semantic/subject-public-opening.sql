SELECT visibility, security_revision::text AS security_revision, clock_timestamp()::text AS "databaseAt"
FROM semantic.subject
WHERE route = :route::integer AND subject_id = :subject_id::uuid;

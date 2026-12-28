INSERT INTO library.hosted_reading_fence AS stored (route, account_id, subject_id, revision)
VALUES (:route::integer, :account_id::uuid, :fence_subject::uuid, 1)
ON CONFLICT (route, account_id, subject_id)
DO UPDATE SET revision = stored.revision + 1
WHERE stored.revision < 9223372036854775807
RETURNING revision::text AS revision;

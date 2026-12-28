SELECT seeking, revision::text AS revision FROM library.reading_match
WHERE route = :route::integer AND account_id = :account_id::uuid AND subject_id = :subject_id::uuid
LIMIT 1;

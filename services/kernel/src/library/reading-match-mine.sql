SELECT subject_id AS "subjectId", revision::text AS revision
FROM library.reading_match
WHERE route = :route::integer AND account_id = :account_id::uuid AND seeking
  AND subject_id > :after::uuid
ORDER BY subject_id LIMIT 21;

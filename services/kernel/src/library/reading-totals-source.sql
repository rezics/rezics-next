SELECT revision::text AS revision, totals
FROM library.reading_total_source
WHERE partition_no = :partition_no::integer AND subject_id = :subject_id::uuid
LIMIT 1;

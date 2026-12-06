SELECT to_char(uuid_extract_timestamp(recorded_transaction_id) AT TIME ZONE 'UTC',
               'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM semantic.revision
WHERE route = :route::integer AND subject_id = :subject_id::uuid AND revision = 1 AND kind = 'create';

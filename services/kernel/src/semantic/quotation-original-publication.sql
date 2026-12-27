-- One creation revision per exact quotation, independently of later edits.
SELECT requested.subject_id::text, created.published_at
FROM unnest(:routes::integer[], :subjects::uuid[]) AS requested(route, subject_id)
JOIN LATERAL (
  SELECT to_char(uuid_extract_timestamp(recorded_transaction_id) AT TIME ZONE 'UTC',
                 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
  FROM semantic.revision
  WHERE route = requested.route AND subject_id = requested.subject_id
    AND revision = 1 AND kind = 'create'
  LIMIT 1
) created ON true;

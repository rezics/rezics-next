-- Recheck a point or one displayed page after the home lock was released.
SELECT EXISTS (
  SELECT 1
  FROM unnest(:subject_ids::uuid[], :revisions::bigint[]) AS expected(subject_id, revision)
  LEFT JOIN LATERAL (
    SELECT revision FROM library.hosted_reading_fence
    WHERE route = :route::integer AND account_id = :account_id::uuid AND subject_id = expected.subject_id
    LIMIT 1
  ) AS stored ON true
  WHERE COALESCE(stored.revision, 0) IS DISTINCT FROM expected.revision
) AS changed
LIMIT 1;

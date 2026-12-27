-- A superseded event may have omitted removals from an older revision.
-- Visit at most 128 current originals and 129 obsolete ones per turn.
SELECT original_id FROM content.realm_subject_candidate
WHERE route = :route::integer AND realm_id = :realm_id::uuid AND thread_id = :thread_id::uuid
  AND active AND NOT (original_id = ANY(:subjects::uuid[]))
ORDER BY original_id LIMIT 129;

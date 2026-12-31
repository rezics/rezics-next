SELECT token, revision, done, voter_id AS "voterId", question_id AS "questionId"
FROM rating.merge_anchor
WHERE route = :route::integer AND target_id = :target_id::uuid
  AND partition_no = :partition_no::integer AND position = :position::bigint
  AND event_seq = :event_seq::integer AND consumer = 'rating_subject_merge_job'
  AND (:token::nullable(uuid) IS NULL OR token = :token::nullable(uuid))
LIMIT 1;

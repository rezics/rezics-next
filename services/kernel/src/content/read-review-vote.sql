SELECT units, revision
FROM rating.vote
WHERE NOT personal AND route = :route::integer AND voter_id = :voter_id::uuid
  AND question_id = :question_id::uuid AND target_id = :target_id::uuid;

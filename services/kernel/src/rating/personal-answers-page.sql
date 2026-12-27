SELECT target_id AS "targetId", units, revision
FROM rating.vote
WHERE route = :route::integer AND voter_id = :voter_id::uuid AND question_id = :question_id::uuid
  AND personal AND units IS NOT NULL AND (units, target_id) < (:after_score::integer, :after_target::uuid)
ORDER BY units DESC, target_id DESC
LIMIT 21;

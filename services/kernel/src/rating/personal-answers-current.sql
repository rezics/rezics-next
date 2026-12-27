SELECT answer.* FROM jsonb_to_recordset(:keys::jsonb) AS k(target_id uuid)
JOIN LATERAL (
  SELECT target_id AS "targetId", units, revision, changed_at AS "changedAt"
  FROM rating.vote
  WHERE route = :route::integer AND voter_id = :voter_id::uuid AND question_id = :question_id::uuid
    AND target_id = k.target_id AND personal AND units IS NOT NULL
  LIMIT 1
) answer ON true;

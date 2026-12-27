UPDATE rating.vote
SET audience = :audience::text, units = :units::nullable(integer), revision = revision + 1, counted_target = :counted_target::uuid,
    counted_revision = CASE WHEN :audience_only::boolean THEN counted_revision ELSE :counted_revision::integer END,
    changed_at = CASE WHEN :audience_only::boolean THEN changed_at ELSE :changed_at::timestamptz END,
    transaction_id = :transaction_id::uuid
WHERE NOT personal AND route = :route AND voter_id = :voter_id::uuid AND question_id = :question_id::uuid
  AND target_id = :target_id::uuid AND revision = :revision
RETURNING route, voter_id AS "voterId", question_id AS "questionId", target_id AS "targetId",
          counted_target AS "countedTarget", counted_revision AS "countedRevision", audience, units, revision,
          changed_at::text AS "changedAt", transaction_id AS "transactionId";

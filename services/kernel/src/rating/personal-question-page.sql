WITH page AS MATERIALIZED (
  (SELECT id, label, meaning, personal_state, personal_lifecycle_revision
   FROM rating.question
   WHERE :question_id::nullable(uuid) IS NULL AND personal AND owner_id = :owner_id::uuid
     AND personal_state = :state::text AND id > :after_id::uuid
   ORDER BY id LIMIT 21)
  UNION ALL
  (SELECT id, label, meaning, personal_state, personal_lifecycle_revision
   FROM rating.question
   WHERE personal AND owner_id = :owner_id::uuid AND id = :question_id::nullable(uuid)
   LIMIT 1)
)
SELECT q.id, q.label, q.meaning, q.personal_state AS state, q.personal_lifecycle_revision AS "lifecycleRevision",
       answer.units, answer.revision
FROM page q
LEFT JOIN LATERAL (
  SELECT units, revision
  FROM rating.vote
  WHERE route = :route::integer AND voter_id = :owner_id::uuid AND personal
    AND question_id = q.id AND target_id = :target_id::uuid
  LIMIT 1
) answer ON true
ORDER BY q.id;

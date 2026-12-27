WITH page AS MATERIALIZED (
  SELECT question_id, target_id FROM rating.vote
  WHERE route = :route::integer AND voter_id = :voter_id::uuid AND personal
  ORDER BY question_id, target_id LIMIT 100 FOR UPDATE
)
DELETE FROM rating.vote v USING page p
WHERE v.route = :route::integer AND v.voter_id = :voter_id::uuid AND v.personal
  AND v.question_id = p.question_id AND v.target_id = p.target_id
RETURNING v.question_id;

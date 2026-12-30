-- At most one owner-local file, including up to 171 chunks, in a terminal step.
DELETE FROM content.music_submission
WHERE id=(
  SELECT id FROM content.music_submission WHERE owner_id=:account::uuid AND route=:route::integer
  ORDER BY id LIMIT 1
)
RETURNING id;

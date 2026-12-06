WITH input AS (
  SELECT :audience_id::nullable(uuid) AS audience_id, :realm_id::nullable(uuid) AS realm_id
), candidate AS MATERIALIZED (
  SELECT b.board_id, b.visibility, input.audience_id
  FROM content.board b CROSS JOIN input
  WHERE b.route = :route::integer
    AND (b.realm_id = input.realm_id OR (b.realm_id IS NULL AND input.realm_id IS NULL))
    AND b.purpose = :purpose::text
    AND ((input.audience_id IS NULL AND b.subject_id IS NULL)
      OR (b.board_id = input.audience_id AND b.subject_id IS NOT NULL))
)
SELECT board_id
FROM candidate
WHERE (audience_id IS NULL AND visibility = 'published')
   OR (audience_id IS NOT NULL AND visibility <> 'taken_down')
LIMIT 1;

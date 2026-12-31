-- A concurrent deletion can move the marker within the committed page.
-- Compare and swap that exact revision too, never a later unprocessed pair.
WITH covered AS MATERIALIZED (
  SELECT revision FROM rating.merge_anchor
  WHERE route = :route::integer AND target_id = :target_id::uuid AND token = :token::uuid
    AND NOT done AND (revision = :revision::bigint OR
      (revision > :revision::bigint
       AND (voter_id, question_id) <= (:voter_id::nullable(uuid), :question_id::nullable(uuid))))
), successor AS MATERIALIZED (
  SELECT voter_id, question_id FROM rating.population_vote
  WHERE :full::boolean AND route = :route::integer AND population_id = :population_id::uuid
    AND target_id = :target_id::uuid
    AND (voter_id, question_id) > (:voter_id::nullable(uuid), :question_id::nullable(uuid))
  ORDER BY voter_id, question_id LIMIT 1 FOR KEY SHARE
), saved AS (
  UPDATE rating.merge_anchor
  SET voter_id = (SELECT voter_id FROM successor), question_id = (SELECT question_id FROM successor),
      done = NOT EXISTS (SELECT FROM successor), revision = revision + 1
  WHERE route = :route::integer AND target_id = :target_id::uuid AND token = :token::uuid
    AND revision = (SELECT revision FROM covered) AND NOT done
  RETURNING done
)
SELECT done AS done FROM saved LIMIT 1;

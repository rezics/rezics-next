-- A single fresh snapshot, including the controls on an empty suffix. The leading
-- population key prevents unrelated Realms from consuming the validation budget.
WITH control AS MATERIALIZED (
  SELECT
    EXISTS (SELECT FROM rating.collection_reset
            WHERE scope = 'population' AND population_id = :population_id::uuid AND stamp > :after::bigint)
    OR EXISTS (SELECT FROM rating.collection_reset
               WHERE scope = 'standard' AND population_id = :global_id::uuid AND stamp > :after::bigint)
    OR (:population_id::uuid <> :global_id::uuid AND
        EXISTS (SELECT FROM rating.collection_reset
                WHERE scope = 'canonical' AND population_id = :global_id::uuid AND stamp > :after::bigint)) AS reset,
    NOT EXISTS (SELECT FROM rating.population_pending
                WHERE route = :route::integer AND population_id = :population_id::uuid AND pending_jobs > 0)
      AND NOT EXISTS (SELECT FROM rating.question_lifecycle
                      WHERE question_id = q.id AND state <> 'active')
      AND (p.start_count IS NULL OR (p.generation > 0 AND p.epoch > 0 AND p.question_identity IS NOT NULL)) AS ready,
    q.revision, q.grain, q.minimum_units AS "minimumUnits", q.maximum_units AS "maximumUnits",
    q.step_units AS "stepUnits", p.start_count IS NOT NULL AS active,
    CASE WHEN octet_length(p.question_identity) <= 128 THEN p.question_identity END AS identity
  FROM rating.question AS q
  LEFT JOIN rating.population_prior_epoch AS p
    ON p.route = :route::integer AND p.question_id = :question_id::uuid AND p.population_id = :population_id::uuid
  WHERE NOT q.personal AND q.id = :question_id::uuid AND q.realm_id IS NULL
), changes AS MATERIALIZED (
  SELECT stamp, subject_id FROM rating.collection_change
  WHERE population_id = :population_id::uuid AND stamp > :after::bigint
  ORDER BY stamp LIMIT :take::integer
)
SELECT control.*, changes.stamp::text AS stamp, changes.subject_id::text AS id
FROM control LEFT JOIN changes ON true
ORDER BY changes.stamp;

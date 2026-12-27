-- One native statement snapshot binds the pending flag and prior to the exact population home.
SELECT home.epoch AS "homeEpoch", home.position::text AS position, home.write_state AS "writeState",
       EXISTS (
         SELECT 1 FROM rating.population_pending
         WHERE route = :route::integer AND population_id = :population_id::uuid AND pending_jobs > 0
       ) AS updating,
       prior.epoch, prior.generation::text AS generation, prior.start_count IS NOT NULL AS active,
       prior.question_identity AS identity
FROM core.partition AS home
LEFT JOIN rating.population_prior_epoch AS prior
  ON prior.partition_no = home.partition_no AND prior.route = :route::integer
 AND prior.question_id = :question_id::uuid AND prior.population_id = :population_id::uuid
WHERE home.partition_no = :partition_no::integer
LIMIT 1;

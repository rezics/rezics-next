SELECT question_id AS "questionId",population_id AS "populationId",target_id AS "targetId",
       counting_key AS "countingKey",revision,at::text AS at
FROM rating.population_vote
WHERE voter_id=:voter_id::uuid AND route=:route::integer
ORDER BY question_id,population_id,target_id
LIMIT 100;

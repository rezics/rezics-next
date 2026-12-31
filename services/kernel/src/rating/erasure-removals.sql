SELECT question_id AS "questionId",population_id AS "populationId",target_id AS "targetId",revision
FROM rating.population_vote_removal
WHERE voter_id=:voter_id::uuid AND route=:route::integer
ORDER BY question_id,population_id,target_id
LIMIT 100;

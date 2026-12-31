DELETE FROM rating.population_vote_removal r
USING unnest(:question_ids::uuid[], :population_ids::uuid[], :target_ids::uuid[], :revisions::integer[])
  AS page(question_id,population_id,target_id,revision)
WHERE r.voter_id=:voter_id::uuid AND r.route=:route::integer
  AND (r.question_id,r.population_id,r.target_id,r.revision) =
      (page.question_id,page.population_id,page.target_id,page.revision)
RETURNING r.question_id;

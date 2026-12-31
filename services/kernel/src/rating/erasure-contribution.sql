WITH slot AS MATERIALIZED (
  SELECT route,subject_id,association_id,actor_route,actor_id
  FROM rating.classification_contribution
  WHERE route=:route::integer AND actor_id=:voter_id::uuid
  ORDER BY subject_id,association_id LIMIT 1 FOR UPDATE
), removed AS (
  DELETE FROM rating.classification_contribution c USING slot s
  WHERE (c.route,c.subject_id,c.association_id,c.actor_route,c.actor_id)=
        (s.route,s.subject_id,s.association_id,s.actor_route,s.actor_id)
  RETURNING c.subject_id,c.association_id,c.binding_hash,c.assessment,c.false_positive,c.eligible
)
SELECT subject_id AS "subjectId",association_id AS "associationId",binding_hash AS "bindingHash",
       assessment,false_positive AS "falsePositive",eligible
FROM removed LIMIT 1;

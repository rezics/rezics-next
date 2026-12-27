-- The finite, routed Subject set and all of its home and publication witnesses share one snapshot.
WITH requested AS MATERIALIZED (
  SELECT subject_id, route, route >> 4 AS partition_no
  FROM unnest(:subject_ids::uuid[], :routes::integer[]) AS keys(subject_id, route)
), homes AS MATERIALIZED (
  SELECT selected.partition_no, home.node, home.epoch, home.position::text AS position, home.write_state,
         population.canonical_generation::text AS generation, publication.generation::text AS publication,
         coverage.canonical_generation::text AS covered, coverage.revision::text AS coverage_revision
  FROM (SELECT DISTINCT partition_no FROM requested) AS selected
  LEFT JOIN core.partition AS home ON home.partition_no = selected.partition_no
  LEFT JOIN semantic.partition_subjects AS population
    ON population.partition_no = selected.partition_no AND population.canonical_populated
  LEFT JOIN rating.realm_rank_generation AS publication
    ON publication.partition_no = selected.partition_no
   AND publication.question_id = :question_id::uuid AND publication.population_id = :population_id::uuid
  LEFT JOIN rating.realm_rank_canonical_state AS coverage ON coverage.partition_no = selected.partition_no
)
SELECT requested.subject_id::text AS "subjectId", homes.partition_no AS partition, homes.node, homes.epoch,
       homes.position, homes.write_state AS state, homes.generation, homes.publication,
       homes.covered, homes.coverage_revision AS "coverageRevision",
       subject.canonical_name AS name, subject.security_revision::text AS "securityRevision",
       figure.count::text, figure.mean::text, figure.score::text, figure.prior_epoch AS "priorEpoch",
       figure.revision::text, figure.as_of AS "asOf", figure.question_identity AS identity,
       figure.published_prior_generation::text AS "priorGeneration",
       figure.pending_position IS NOT NULL AS pending, rank.score::text AS "rankScore",
       rank.canonical_name AS "rankName",
       ROW(rank.count, rank.mean, rank.prior_epoch, rank.prior_generation, rank.revision, rank.as_of, rank.question_identity)
         IS NOT DISTINCT FROM
       ROW(figure.count, figure.mean, figure.prior_epoch, figure.published_prior_generation,
           figure.revision, figure.as_of, figure.question_identity) AS agrees
FROM requested
JOIN homes ON homes.partition_no = requested.partition_no
LEFT JOIN semantic.subject AS subject
  ON subject.route = requested.route AND subject.subject_id = requested.subject_id
LEFT JOIN rating.public_figure AS figure
  ON figure.route = requested.route AND figure.partition_no = requested.partition_no AND figure.subject_id = requested.subject_id
 AND figure.question_id = :question_id::uuid AND figure.population_id = :population_id::uuid
LEFT JOIN rating.realm_rank AS rank
  ON rank.partition_no = requested.partition_no AND rank.subject_id = requested.subject_id
 AND rank.question_id = :question_id::uuid AND rank.population_id = :population_id::uuid;

-- A bounded set of full subject keys; the lateral point lookup cannot turn into a figure-table hash scan.
SELECT q.id AS "questionId", q.grain, q.minimum_units AS "minimumUnits",
       q.maximum_units AS "maximumUnits", q.step_units AS "stepUnits",
       requested.subject_id::text AS "subjectId", figure.count::text AS count,
       figure.mean::text AS mean, figure.score::text AS score,
       figure.prior_epoch AS "priorEpoch", figure.revision::text AS revision,
       figure.pending_position IS NOT NULL AS pending
FROM rating.question q
CROSS JOIN jsonb_to_recordset(:subjects::jsonb) AS requested(partition_no integer, route integer, subject_id uuid)
LEFT JOIN LATERAL (
  SELECT count, mean, score, prior_epoch, revision, pending_position
  FROM rating.public_figure
  WHERE partition_no = requested.partition_no
    AND route = requested.route
    AND question_id = q.id
    AND population_id = :population_id::uuid
    AND subject_id = requested.subject_id
  LIMIT 1
) AS figure ON true
WHERE NOT q.personal AND q.id = :question_id::uuid;

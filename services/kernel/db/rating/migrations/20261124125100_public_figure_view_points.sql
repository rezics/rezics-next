-- migrate:up
-- A bounded key page always seeks the unique figure key, including when a tiny table fits in one heap page.
CREATE FUNCTION rating.public_figure_view_points(p_question uuid, p_population uuid, p_subjects jsonb)
RETURNS TABLE ("subjectId" text, grain text, "minimumUnits" integer, "maximumUnits" integer,
               "stepUnits" integer, count text, mean text, score text, "priorEpoch" integer,
               revision text, pending boolean)
LANGUAGE sql STABLE SET enable_seqscan = off AS $$
SELECT requested.subject_id::text AS "subjectId", q.grain, q.minimum_units AS "minimumUnits",
       q.maximum_units AS "maximumUnits", q.step_units AS "stepUnits", figure.count::text AS count,
       figure.mean::text AS mean, figure.score::text AS score,
       figure.prior_epoch AS "priorEpoch", figure.revision::text AS revision,
       figure.pending_position IS NOT NULL AS pending
FROM rating.question q
CROSS JOIN jsonb_to_recordset(p_subjects) AS requested(partition_no integer, route integer, subject_id uuid)
LEFT JOIN LATERAL (
  SELECT f.count, f.mean, f.score, f.prior_epoch, f.revision, f.pending_position
  FROM rating.public_figure f
  WHERE partition_no = requested.partition_no
    AND route = requested.route
    AND question_id = q.id
    AND population_id = p_population
    AND subject_id = requested.subject_id
  LIMIT 1
) AS figure ON true
WHERE q.id = p_question;
$$;

-- migrate:down
DROP FUNCTION rating.public_figure_view_points(uuid,uuid,jsonb);

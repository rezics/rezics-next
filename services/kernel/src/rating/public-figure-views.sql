-- The native batch anchors missing figures to the selected question and seeks each full key.
SELECT "subjectId", grain, "minimumUnits", "maximumUnits", "stepUnits",
       count, mean, score, "priorEpoch", revision, pending
FROM rating.public_figure_view_points(:question_id::uuid, :population_id::uuid, :subjects::jsonb);

SELECT minimum_units AS "minimumUnits", maximum_units AS "maximumUnits", step_units AS "stepUnits"
FROM rating.question
WHERE NOT personal AND id = :question_id::uuid;

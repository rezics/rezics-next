SELECT own.* FROM unnest(:ids::uuid[]) AS k(id)
JOIN LATERAL (
  SELECT q.id, q.owner_id AS "ownerId", q.realm_id AS "realmId", q.meaning, q.revision, q.label,
         q.grain, q.minimum_units AS "minimumUnits", q.maximum_units AS "maximumUnits", q.step_units AS "stepUnits",
         COALESCE(l.state, 'active') AS "lifecycleState", COALESCE(l.revision, 1) AS "lifecycleRevision",
         h.label AS "presentationLabel", h.revision AS "labelRevision"
  FROM rating.question q
  LEFT JOIN rating.question_label_head h ON h.question_id = q.id
  LEFT JOIN rating.question_lifecycle l ON l.question_id = q.id
  WHERE NOT q.personal AND q.id = k.id
  LIMIT 1
) own ON true;

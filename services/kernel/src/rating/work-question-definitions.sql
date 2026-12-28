-- Each pair was admitted on this snapshot. Both IDs route to the same
-- home. Never fetch a definition by a display label or by owner account.
SELECT definition.*
FROM unnest(:ids::uuid[], :realms::uuid[]) WITH ORDINALITY AS wanted(id, realm_id, position)
CROSS JOIN LATERAL (
  SELECT q.id, q.realm_id AS "realmId", q.meaning, q.revision, q.label, q.grain,
         q.minimum_units AS "minimumUnits", q.maximum_units AS "maximumUnits", q.step_units AS "stepUnits",
         h.label AS "presentationLabel", h.revision AS "labelRevision",
         coalesce(l.state, 'active') AS "lifecycleState", coalesce(l.revision, 1) AS "lifecycleRevision"
  FROM rating.question q
  JOIN rating.question_label_head h ON h.question_id = q.id AND h.realm_id = q.realm_id AND h.grain = q.grain
  LEFT JOIN rating.question_lifecycle l ON l.question_id = q.id
  WHERE q.id = wanted.id AND q.realm_id = wanted.realm_id AND NOT q.personal AND q.grain = 'work'
    AND h.selectable AND coalesce(l.state, 'active') = 'active'
  LIMIT 1
) definition
ORDER BY wanted.position;

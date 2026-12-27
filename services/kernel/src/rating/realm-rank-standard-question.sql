-- Standard question only. A missing home is distinct from an absent definition.
SELECT home.write_state AS "writeState", home.moved_to AS "movedTo",
       home.epoch AS "homeEpoch", home.position::text AS "homePosition",
       q.id, q.owner_id AS "ownerId", q.realm_id AS "realmId", q.meaning, q.revision, q.label,
       q.grain, q.minimum_units AS "minimumUnits", q.maximum_units AS "maximumUnits", q.step_units AS "stepUnits",
       COALESCE(lifecycle.state, 'active') AS "lifecycleState",
       COALESCE(lifecycle.revision, 1) AS "lifecycleRevision",
       h.label AS "presentationLabel", h.revision AS "labelRevision"
FROM core.partition AS home
LEFT JOIN rating.question q ON NOT q.personal AND q.id = :question_id::uuid AND home.write_state <> 'moved'
LEFT JOIN rating.question_label_head h ON h.question_id = q.id
LEFT JOIN rating.question_lifecycle lifecycle ON lifecycle.question_id = q.id
WHERE home.partition_no = :partition_no::integer
LIMIT 1;

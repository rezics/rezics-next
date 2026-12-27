INSERT INTO rating.question
  (id, owner_id, personal, revision, meaning, label, grain, minimum_units, maximum_units, step_units)
VALUES (:id::uuid, :owner_id::uuid, true, 1, :meaning::text, :label::text, 'work', 0, 10, 1);

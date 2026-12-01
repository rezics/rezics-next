-- migrate:up
CREATE INDEX candidate_selected_follows_slots
  ON semantic.candidate (route, subject_id, slot_id)
  WHERE property = 'wdt:P155' AND statement->'value'->>'type' = 'value';

CREATE INDEX fact_selected_follows_slots
  ON semantic.fact (route, subject_id, slot_id)
  WHERE kind = 'statement' AND operation = 'assert' AND property = 'wdt:P155'
    AND body->'value'->>'type' = 'value';

-- migrate:down
DROP INDEX semantic.fact_selected_follows_slots;
DROP INDEX semantic.candidate_selected_follows_slots;

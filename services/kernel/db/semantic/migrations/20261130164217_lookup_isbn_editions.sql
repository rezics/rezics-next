-- migrate:up
CREATE INDEX candidate_isbn_edition_lookup ON semantic.candidate
  (replace(statement->'value'->>'content', '-', ''), route, subject_id)
  WHERE property = 'schema:isbn' AND statement->'value'->>'type' = 'value'
    AND replace(statement->'value'->>'content', '-', '') ~ '^97[89][0-9]{10}$';

CREATE INDEX fact_isbn_edition_lookup ON semantic.fact
  (replace(body->'value'->>'content', '-', ''), route, subject_id)
  WHERE kind = 'statement' AND operation = 'assert' AND property = 'schema:isbn'
    AND body->'value'->>'type' = 'value'
    AND replace(body->'value'->>'content', '-', '') ~ '^97[89][0-9]{10}$';

-- migrate:down
DROP INDEX semantic.fact_isbn_edition_lookup;
DROP INDEX semantic.candidate_isbn_edition_lookup;

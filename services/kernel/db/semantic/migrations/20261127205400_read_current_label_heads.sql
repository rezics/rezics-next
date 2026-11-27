-- migrate:up
-- A term edit can leave arbitrarily many old label slots for a Subject. Only
-- the active head for each language identifies its current slot and support.
CREATE VIEW semantic.current_label_fact AS
SELECT head.route, head.subject_id, head.language, head.slot_id, fact.log_seq,
       fact.kind, fact.operation, fact.property, fact.statement_id, fact.body,
       head.support_transaction_id AS recorded_transaction_id
FROM semantic.term_head AS head
CROSS JOIN LATERAL (
  SELECT f.log_seq, f.kind, f.operation, f.property, f.statement_id, f.body
  FROM (
    -- Limit the access path to the active slot before filtering its bounded history.
    SELECT log_seq, kind, operation, language, property, statement_id, body
    FROM semantic.fact
    WHERE route = head.route AND subject_id = head.subject_id AND slot_id = head.slot_id
      AND log_seq >= head.first_seq
    ORDER BY log_seq DESC OFFSET 0
  ) AS f
  WHERE f.kind = 'label' AND f.language = head.language AND f.operation = 'assert'
  ORDER BY f.log_seq DESC LIMIT 1
) AS fact
WHERE head.kind = 'label' AND head.active;

-- migrate:down
DROP VIEW semantic.current_label_fact;

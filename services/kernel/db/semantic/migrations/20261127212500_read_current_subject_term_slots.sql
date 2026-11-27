-- migrate:up
CREATE FUNCTION semantic.read_current_subject_terms(subject_route integer, subject_key uuid)
RETURNS TABLE (
  route integer, subject_id uuid, slot_id uuid, log_seq integer, operation text,
  kind text, language text, property text, statement_id uuid, body jsonb,
  recorded_transaction_id uuid, release text, relation boolean, erasure_key bigint
)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT head.route, head.subject_id, current_slot.slot_id, current_slot.log_seq,
         current_slot.operation, current_slot.kind, current_slot.language, current_slot.property,
         current_slot.statement_id, current_slot.body, head.support_transaction_id,
         current_slot.release, current_slot.relation, current_slot.erasure_key
  FROM semantic.term_head AS head
  CROSS JOIN LATERAL (
    -- Seek to the floor on this Subject. All remaining rows of the first slot
    -- tie on its ID. An absent slot can reach the next slot, which is rejected below.
    SELECT fact.*
    FROM semantic.fact AS fact
    WHERE fact.route = head.route AND fact.subject_id = head.subject_id
      AND (fact.slot_id, fact.log_seq) >= (head.slot_id, head.first_seq)
    ORDER BY fact.slot_id FETCH FIRST 1 ROW WITH TIES
  ) AS current_slot
  WHERE head.route = subject_route AND head.subject_id = subject_key AND head.active
    AND current_slot.slot_id = head.slot_id AND current_slot.operation = 'assert'
$$;

-- migrate:down
DROP FUNCTION semantic.read_current_subject_terms(integer, uuid);

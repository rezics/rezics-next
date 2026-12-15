SELECT f.statement_id::text AS candidate_id, f.body AS statement, f.body->>'rank' AS rank, f.relation,
       r.release, r.revision, f.log_seq AS view_order, f.operation, f.recorded_transaction_id::text AS tx
FROM (SELECT :route::integer AS route, :subject_id::uuid AS wanted_subject, :slot_id::uuid AS wanted_slot) AS input
JOIN LATERAL (
  SELECT * FROM semantic.fact
  WHERE route = input.route AND subject_id = input.wanted_subject
    AND slot_id BETWEEN input.wanted_slot AND input.wanted_slot
    AND route >= (input.route / 16) * 16 AND route < (input.route / 16 + 1) * 16
  -- Seek one closed slot range in primary-key order. Keep every operation
  -- in that slot, including long histories. An absent slot cannot reach a neighbor.
  ORDER BY slot_id FETCH FIRST 1 ROW WITH TIES
) f ON true
JOIN LATERAL (
  SELECT revision, release FROM semantic.revision
  WHERE route = input.route AND subject_id = f.subject_id AND recorded_transaction_id = f.recorded_transaction_id
    AND route >= (input.route / 16) * 16 AND route < (input.route / 16 + 1) * 16
  OFFSET 0
  LIMIT 1
) r ON true
ORDER BY f.log_seq;

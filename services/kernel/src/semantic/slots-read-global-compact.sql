SELECT wanted.idx, f.statement_id::text AS candidate_id, f.body AS statement, f.body->>'rank' AS rank,
       f.relation, r.release, r.revision, f.log_seq AS view_order, f.operation, f.recorded_transaction_id::text AS tx
FROM jsonb_to_recordset(:slots::jsonb) wanted(idx integer, route integer, subject_id uuid, slot_id uuid)
JOIN LATERAL (
  SELECT * FROM semantic.fact
  WHERE route = wanted.route AND subject_id = wanted.subject_id
    AND slot_id BETWEEN wanted.slot_id AND wanted.slot_id
    AND route >= (wanted.route / 16) * 16 AND route < (wanted.route / 16 + 1) * 16
  -- Seek one closed slot range in primary-key order. Keep every operation
  -- in that slot, including long histories. An absent slot cannot reach a neighbor.
  ORDER BY slot_id FETCH FIRST 1 ROW WITH TIES
) f ON true
JOIN LATERAL (
  SELECT revision, release FROM semantic.revision
  WHERE route = wanted.route AND subject_id = f.subject_id AND recorded_transaction_id = f.recorded_transaction_id
    AND route >= (wanted.route / 16) * 16 AND route < (wanted.route / 16 + 1) * 16
  LIMIT 1
) r ON true
WHERE wanted.idx IS NOT NULL
ORDER BY wanted.idx, f.log_seq;

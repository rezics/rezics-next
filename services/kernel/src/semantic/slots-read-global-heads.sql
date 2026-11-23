-- One indexed head per addressed slot. Only expanded slots have an editorial adoption.
SELECT wanted.idx, head.operation, to_jsonb(adopted) AS adoption
FROM jsonb_to_recordset(:slots::jsonb) wanted(idx integer, route integer, subject_id uuid, slot_id uuid)
JOIN LATERAL (
  SELECT f.operation FROM semantic.fact f
  WHERE f.route = wanted.route AND f.subject_id = wanted.subject_id AND f.slot_id = wanted.slot_id
  ORDER BY f.log_seq DESC LIMIT 1
) head ON true
LEFT JOIN LATERAL (
  SELECT a.mode, a.head, a.selection, a.revision FROM semantic.adoption a
  WHERE head.operation = 'expand' AND a.route = wanted.route AND a.subject_id = wanted.subject_id
    AND a.slot_id = wanted.slot_id AND a.context_id = :context_id::uuid
  ORDER BY a.head DESC LIMIT 1
) adopted ON true
WHERE wanted.idx IS NOT NULL;

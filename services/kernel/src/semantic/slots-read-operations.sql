-- A Context overlays one shared Global choice. Suppression applies even to an empty slot.
SELECT wanted.idx, head.operation, coalesce(own.mode, wanted.fallback) AS mode,
       CASE WHEN own.mode = 'replace' THEN to_jsonb(own) ELSE to_jsonb(inherited) END AS adoption
FROM jsonb_to_recordset(:slots::jsonb) AS wanted(
  idx integer, route integer, subject_id uuid, slot_id uuid, fallback text
)
LEFT JOIN LATERAL (
  SELECT f.operation FROM semantic.fact f
  WHERE f.route = wanted.route AND f.subject_id = wanted.subject_id AND f.slot_id = wanted.slot_id
  ORDER BY f.log_seq DESC LIMIT 1
) head ON true
LEFT JOIN LATERAL (
  SELECT a.mode, a.head, a.selection, a.revision FROM semantic.adoption a
  WHERE head.operation = 'expand' AND a.route = wanted.route AND a.subject_id = wanted.subject_id
    AND a.slot_id = wanted.slot_id AND a.context_id = :context_id::uuid
  ORDER BY a.head DESC LIMIT 1
) own ON true
LEFT JOIN LATERAL (
  SELECT a.mode, a.head, a.selection, a.revision FROM semantic.adoption a
  WHERE head.operation = 'expand' AND coalesce(own.mode, wanted.fallback) = 'inherit'
    AND a.route = wanted.route AND a.subject_id = wanted.subject_id
    AND a.slot_id = wanted.slot_id AND a.context_id = :global_context::uuid
  ORDER BY a.head DESC LIMIT 1
) inherited ON true
WHERE wanted.idx IS NOT NULL;

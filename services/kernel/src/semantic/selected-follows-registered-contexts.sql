WITH slots AS (
  SELECT *
  FROM jsonb_to_recordset(:slots::jsonb) AS slot(route integer, holder uuid, id uuid)
)
SELECT DISTINCT registered.context_id::text AS context_id
FROM slots
CROSS JOIN LATERAL (
  SELECT registry.context_id
  FROM semantic.relation_context_slot registry
  WHERE registry.route = slots.route AND registry.subject_id = slots.holder AND registry.slot_id = slots.id
  ORDER BY registry.context_id
  LIMIT :fetch_contexts::integer
) registered
ORDER BY context_id;

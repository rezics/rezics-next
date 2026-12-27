-- Capture the registration high key with the inline probe. A later withdrawal
-- page only needs these exact addresses, including those no longer readable.
WITH scope AS MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :slot_id::uuid AS slot_id,
    COALESCE(:through::nullable(uuid), (
      SELECT context_id FROM semantic.relation_context_slot
      WHERE (route, subject_id, slot_id) = (:route::integer, :subject_id::uuid, :slot_id::uuid)
      ORDER BY context_id DESC LIMIT 1
    )) AS last_context
)
SELECT r.context_id::text AS context_id, scope.last_context::text AS last_context
FROM scope CROSS JOIN LATERAL (
  SELECT context_id FROM semantic.relation_context_slot
  WHERE (route, subject_id, slot_id) = (scope.route, scope.subject_id, scope.slot_id)
    AND context_id > :after::uuid AND context_id <= scope.last_context
  ORDER BY context_id LIMIT :page_size::integer
) r
ORDER BY r.context_id;

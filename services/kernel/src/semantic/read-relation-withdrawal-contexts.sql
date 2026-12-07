SELECT context_id::text
FROM semantic.relation_context_slot
WHERE (route, subject_id, slot_id) = (:route::integer, :subject_id::uuid, :slot_id::uuid)
  AND context_id > :after::uuid AND context_id <> '00000000-0000-8000-8000-000000000000'::uuid
ORDER BY context_id
LIMIT :page_size::integer;

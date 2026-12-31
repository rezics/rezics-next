SELECT context_id::text AS context_id FROM semantic.relation_context_slot registry
WHERE route = :route::integer AND subject_id = :subject_id::uuid AND slot_id = :slot::uuid
  AND context_id > :after::uuid
ORDER BY registry.context_id LIMIT :page_size::integer;

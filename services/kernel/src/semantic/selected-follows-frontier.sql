SELECT context_id::text AS context, root::text AS root, vertex::text AS vertex, cursor
FROM semantic.follows_step AS step
WHERE scan_id = :scan_id::uuid AND cursor IS NOT NULL
ORDER BY step.context_id, step.root, step.vertex LIMIT :page_size::integer;

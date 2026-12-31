SELECT context_id::text AS context, root::text AS root, vertex::text AS vertex, cursor
FROM semantic.follows_step
WHERE scan_id = :scan_id::uuid AND cursor IS NOT NULL
ORDER BY context_id, root, vertex LIMIT :page_size::integer;

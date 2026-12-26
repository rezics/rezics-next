WITH page AS MATERIALIZED (
  SELECT route, editor_id, catalogue_id FROM content.manuscript_title_locator
  WHERE catalogue_id = :catalogue_id::uuid AND route BETWEEN :first_route::integer AND :last_route::integer
  ORDER BY route, editor_id LIMIT 25
)
DELETE FROM content.manuscript_title_locator l USING page p
WHERE l.route = p.route AND l.editor_id = p.editor_id AND l.catalogue_id = p.catalogue_id;

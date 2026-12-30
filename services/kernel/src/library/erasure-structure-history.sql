WITH page AS MATERIALIZED (
  SELECT route,collection_id,change_no FROM library.collection_structure_history
  WHERE route=:route::integer AND collection_id=:collection_id::uuid
  ORDER BY change_no LIMIT 64
)
DELETE FROM library.collection_structure_history h USING page
WHERE (h.route,h.collection_id,h.change_no)=(page.route,page.collection_id,page.change_no)
RETURNING true AS removed;

-- Keep only the published members of a surviving contribution. The partial
-- index bounds deletion of private tombstones even for a large live list.
WITH page AS MATERIALIZED (
  SELECT route,collection_id,member_id FROM library.collection_member
  WHERE route=:route::integer AND collection_id=:collection_id::uuid AND deletion_id IS NOT NULL
  ORDER BY member_id LIMIT 64
)
DELETE FROM library.collection_member m USING page
WHERE (m.route,m.collection_id,m.member_id)=(page.route,page.collection_id,page.member_id)
RETURNING true AS removed;

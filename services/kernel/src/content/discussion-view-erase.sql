WITH page AS MATERIALIZED (
  SELECT view_id FROM content.discussion_view
  WHERE route = :route::integer AND account_id = :owner::uuid
  ORDER BY view_id LIMIT :limit::integer FOR UPDATE
)
DELETE FROM content.discussion_view
WHERE route = :route::integer AND account_id = :owner::uuid AND view_id IN (SELECT view_id FROM page)
RETURNING view_id;

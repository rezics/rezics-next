DELETE FROM content.discussion_view
WHERE route = :route::integer AND account_id = :owner::uuid AND view_id = :view_id::uuid
  AND revision = :expected::integer
RETURNING revision;

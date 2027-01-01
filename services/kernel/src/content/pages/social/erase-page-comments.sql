DELETE FROM content.blog_comment
WHERE route = :route::integer AND page_id = :page::uuid AND comment_id IN (
  SELECT comment_id FROM content.blog_comment
  WHERE route = :route::integer AND page_id = :page::uuid
  ORDER BY comment_id LIMIT 50
);

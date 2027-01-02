DELETE FROM content.blog_comment
WHERE (route, page_id, comment_id) IN (
  SELECT route, page_id, comment_id FROM content.blog_comment
  WHERE author_id = :account::uuid
  ORDER BY route, page_id, comment_id LIMIT 50
);

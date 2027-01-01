DELETE FROM content.blog_comment
WHERE route = :route::integer AND page_id = :page::uuid AND article_id = :article::uuid
  AND comment_id = :comment::uuid AND (author_id = :account::uuid OR :moderator::boolean);

UPDATE content.blog_comment SET hidden = :hidden::boolean
WHERE route = :route::integer AND page_id = :page::uuid AND article_id = :article::uuid
  AND comment_id = :comment::uuid;

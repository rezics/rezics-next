-- A reply holds its visible parent through commit. Cross-article or hidden parents fail closed.
SELECT author_id FROM content.blog_comment
WHERE route = :route::integer AND page_id = :page::uuid AND article_id = :article::uuid
  AND comment_id = :parent::uuid AND NOT hidden
LIMIT 1 FOR SHARE;

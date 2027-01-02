-- The member can write on a Page whose route differs from their account.
(SELECT route,page_id,article_id FROM content.blog_article WHERE author_id=:account::uuid LIMIT 1)
UNION ALL
(SELECT route,page_id,article_id FROM content.blog_revision WHERE editor_id=:account::uuid LIMIT 1)
LIMIT 1;

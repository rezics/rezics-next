SELECT article_id,head_revision_id FROM content.blog_article
WHERE route=:route AND page_id=:page_id
ORDER BY article_id LIMIT 1 FOR UPDATE;

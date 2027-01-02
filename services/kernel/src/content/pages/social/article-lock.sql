-- Publication updates acquire this article first. Recheck the effective release after the lock.
SELECT article_id FROM content.blog_article
WHERE route = :route::integer AND page_id = :page::uuid AND article_id = :article::uuid AND removed_at IS NULL
LIMIT 1 FOR SHARE;

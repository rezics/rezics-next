SELECT v.comments_enabled
FROM content.blog_article a
JOIN content.blog_release r ON r.route = a.route AND r.page_id = a.page_id AND r.article_id = a.article_id
JOIN content.blog_revision v ON v.route = r.route AND v.page_id = r.page_id
  AND v.article_id = r.article_id AND v.revision_id = r.revision_id
WHERE a.route = :route::integer AND a.page_id = :page_id::uuid AND a.article_id = :article_id::uuid
  AND a.removed_at IS NULL AND r.visibility IN ('public', 'unlisted')
  AND r.starts_at <= :at::text::timestamptz AND (r.ends_at IS NULL OR r.ends_at > :at::text::timestamptz)
ORDER BY r.starts_at DESC
LIMIT 1;

SELECT a.article_id, a.kind, a.slug, a.language, a.author_id,
       r.revision_id, r.starts_at, r.published_at, r.visibility, r.choices,
       v.title, v.summary, v.cover_url, v.byline, v.original_date, v.comments_enabled,
       v.canonical_bytes, v.body_sha256, v.licence, v.subject_ids
FROM content.blog_article a
JOIN content.blog_release r ON r.route = a.route AND r.page_id = a.page_id AND r.article_id = a.article_id
JOIN content.blog_revision v ON v.route = r.route AND v.page_id = r.page_id
  AND v.article_id = r.article_id AND v.revision_id = r.revision_id
WHERE a.route = :route::integer AND a.page_id = :page_id::uuid AND a.slug = :slug::text
  AND a.removed_at IS NULL
  AND r.starts_at <= :at::text::timestamptz AND (r.ends_at IS NULL OR r.ends_at > :at::text::timestamptz)
  AND (r.visibility = 'public' OR (r.visibility = 'unlisted' AND :direct::boolean))
ORDER BY r.starts_at DESC
LIMIT 1;

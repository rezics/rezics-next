-- Select at most one preview per followed Page before loading revision metadata.
SELECT p.page_id, s.article_id, s.revision_id, s.starts_at, s.published_at, s.visibility, s.choices,
       s.kind, s.slug, s.language, s.author_id, v.title, v.summary, v.cover_url,
       v.byline, v.original_date, v.comments_enabled
FROM unnest(:routes::integer[], :ids::uuid[]) p(route, page_id)
CROSS JOIN LATERAL (
  SELECT c.article_id, c.revision_id, c.starts_at, c.published_at, c.visibility, c.choices,
         a.kind, a.slug, a.language, a.author_id
  FROM (
    SELECT r.article_id, r.revision_id, r.starts_at, r.published_at, r.ends_at, r.visibility, r.choices
    FROM content.blog_release r
    WHERE r.route = p.route AND r.page_id = p.page_id AND r.visibility = 'public'
      AND r.published_at <= :at::text::timestamptz
    ORDER BY r.published_at DESC, r.article_id DESC, r.starts_at DESC
    LIMIT :size::integer
  ) c
  JOIN content.blog_article a ON a.route = p.route AND a.page_id = p.page_id AND a.article_id = c.article_id
  WHERE a.removed_at IS NULL AND a.kind = 'article'
    AND c.starts_at <= :at::text::timestamptz
    AND (c.ends_at IS NULL OR c.ends_at > :at::text::timestamptz)
  ORDER BY c.published_at DESC, c.article_id DESC, c.starts_at DESC
  LIMIT 1
) s
JOIN content.blog_revision v ON v.route = p.route AND v.page_id = p.page_id
  AND v.article_id = s.article_id AND v.revision_id = s.revision_id;

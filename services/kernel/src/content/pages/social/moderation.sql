-- Moderators can review a withdrawn discussion. A link requires an effective release.
WITH selected AS MATERIALIZED (
  SELECT route, page_id, article_id, comment_id, author_id, body, created_at, parent_id, hidden
  FROM content.blog_comment
  WHERE route = :route::integer AND page_id = :page::uuid
    AND (created_at, comment_id) < (
      COALESCE(:before::nullable(timestamptz), 'infinity'::timestamptz),
      COALESCE(:position::nullable(uuid), 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
  ORDER BY created_at DESC, comment_id DESC
  LIMIT :size::integer
)
SELECT s.comment_id, s.article_id, s.author_id, s.body, s.created_at, s.hidden,
       p.comment_id AS parent_id, p.author_id AS parent_author_id, left(p.body, 180) AS parent_body,
       CASE WHEN r.revision_id IS NOT NULL THEN a.slug END AS article_slug, v.title AS article_title
FROM selected s
LEFT JOIN content.blog_comment p
  ON (p.route, p.page_id, p.article_id, p.comment_id) = (s.route, s.page_id, s.article_id, s.parent_id)
  AND NOT p.hidden
JOIN content.blog_article a
  ON (a.route, a.page_id, a.article_id) = (s.route, s.page_id, s.article_id)
LEFT JOIN content.blog_release r
  ON (r.route, r.page_id, r.article_id) = (a.route, a.page_id, a.article_id)
  AND a.removed_at IS NULL
  AND r.starts_at <= :instant::timestamptz AND (r.ends_at IS NULL OR r.ends_at > :instant::timestamptz)
JOIN content.blog_revision v
  ON (v.route, v.page_id, v.article_id) = (a.route, a.page_id, a.article_id)
  AND v.revision_id = COALESCE(r.revision_id, a.head_revision_id)
ORDER BY s.created_at DESC, s.comment_id DESC;

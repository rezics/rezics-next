-- Seek listed slots first. Ended slots and sparse matches consume a key so a
-- long run of rejected releases never turns a small response into a full scan.
WITH candidates AS MATERIALIZED (
  SELECT r.route, r.page_id, r.article_id, r.revision_id, r.starts_at, r.published_at, r.visibility, r.choices,
         r.starts_at <= :at::text::timestamptz AND (r.ends_at IS NULL OR r.ends_at > :at::text::timestamptz) AS active
  FROM content.blog_release r
  WHERE r.route = :route::integer AND r.page_id = :page_id::uuid AND r.visibility = 'public'
    AND r.published_at <= :at::text::timestamptz
    AND r.published_at >= :since::text::timestamptz
    AND (r.published_at, r.article_id, r.starts_at) <
        (:before::text::timestamptz, :before_id::uuid, :before_start::text::timestamptz)
  ORDER BY r.published_at DESC, r.article_id DESC, r.starts_at DESC
  LIMIT :size::integer
), sized AS MATERIALIZED (
  SELECT c.route, c.page_id, c.article_id, c.revision_id, c.starts_at, c.published_at, c.visibility, c.choices,
         c.active AND a.removed_at IS NULL AS readable,
         a.kind, a.slug, a.language, a.author_id, v.title, v.summary, v.cover_url,
         v.byline, v.original_date, v.comments_enabled,
         sum(CASE WHEN :search::boolean AND c.active AND a.removed_at IS NULL
                  THEN octet_length(v.search_text) ELSE 0 END)
           OVER (ORDER BY c.published_at DESC, c.article_id DESC, c.starts_at DESC ROWS UNBOUNDED PRECEDING)
           <= :budget::integer AS fits
  FROM candidates c
  JOIN content.blog_article a ON a.route = c.route AND a.page_id = c.page_id AND a.article_id = c.article_id
  JOIN content.blog_revision v ON v.route = c.route AND v.page_id = c.page_id
    AND v.article_id = c.article_id AND v.revision_id = c.revision_id
)
SELECT s.*,
       CASE WHEN :search::boolean AND s.fits AND s.readable THEN (
         SELECT v.search_text
         FROM content.blog_revision v
         WHERE v.route = s.route AND v.page_id = s.page_id
           AND v.article_id = s.article_id AND v.revision_id = s.revision_id
       ) END AS search_text
FROM sized s
ORDER BY s.published_at DESC, s.article_id DESC, s.starts_at DESC;

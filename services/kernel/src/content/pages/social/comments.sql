-- Seek the visible range before resolving the immediate parent. Replies survive parent removal.
WITH selected AS MATERIALIZED (
  SELECT route, page_id, article_id, comment_id, author_id, body, created_at, parent_id, hidden
  FROM content.blog_comment
  WHERE route = :route::integer AND page_id = :page::uuid AND article_id = :article::uuid AND NOT hidden
    AND (created_at, comment_id) < (
      COALESCE(:before::nullable(timestamptz), 'infinity'::timestamptz),
      COALESCE(:position::nullable(uuid), 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
    AND (created_at, comment_id) <= (
      CASE WHEN :start_at::nullable(uuid) IS NULL THEN 'infinity'::timestamptz ELSE (
        SELECT target.created_at FROM content.blog_comment target
        WHERE target.route = :route::integer AND target.page_id = :page::uuid AND target.article_id = :article::uuid
          AND target.comment_id = :start_at::nullable(uuid) AND NOT target.hidden
      ) END, COALESCE(:start_at::nullable(uuid), 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
  ORDER BY created_at DESC, comment_id DESC
  LIMIT :size::integer
)
SELECT s.comment_id, s.article_id, s.author_id, s.body, s.created_at, s.hidden,
       p.comment_id AS parent_id, p.author_id AS parent_author_id, left(p.body, 180) AS parent_body
FROM selected s
LEFT JOIN content.blog_comment p
  ON (p.route, p.page_id, p.article_id, p.comment_id) = (s.route, s.page_id, s.article_id, s.parent_id)
  AND NOT p.hidden
ORDER BY s.created_at DESC, s.comment_id DESC;

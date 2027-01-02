-- A direct image has the same disclosure as its direct article. Never consult the draft head.
SELECT :media::uuid=ANY(v.media_ids) AS selected
FROM content.blog_release r
JOIN content.blog_revision v USING(route,page_id,article_id,revision_id)
WHERE r.route=:route::integer AND r.page_id=:page::uuid AND r.article_id=:article::uuid
  AND r.starts_at<=:at::text::timestamptz AND (r.ends_at IS NULL OR r.ends_at>:at::text::timestamptz)
ORDER BY r.starts_at DESC LIMIT 1;

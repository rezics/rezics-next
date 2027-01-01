-- A scheduled replacement changes the public inventory without another write.
-- Include unlisted replacements because they can end a formerly public release.
SELECT starts_at, article_id
FROM content.blog_release
WHERE route = :route::integer AND page_id = :page_id::uuid AND starts_at <= :at::text::timestamptz
ORDER BY starts_at DESC, article_id DESC
LIMIT 1;

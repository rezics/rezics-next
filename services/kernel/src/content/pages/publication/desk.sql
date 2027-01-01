-- Only one branch runs. Seek by Page, author or exact ID before loading any
-- revision data. In particular an author never scans another writer's drafts.
WITH candidates AS MATERIALIZED (
  (SELECT a.* FROM content.blog_article a
   WHERE :target::nullable(uuid) IS NULL AND :author::nullable(uuid) IS NULL
     AND a.route=:route AND a.page_id=:page_id AND a.removed=:deleted::boolean
     AND (a.updated_at,a.article_id)<(:before_at::text::timestamptz,:before_id::uuid)
   ORDER BY a.updated_at DESC,a.article_id DESC LIMIT :size::integer)
  UNION ALL
  (SELECT a.* FROM content.blog_article a
   WHERE :target::nullable(uuid) IS NULL AND :author::nullable(uuid) IS NOT NULL
     AND a.route=:route AND a.page_id=:page_id AND a.removed=:deleted::boolean
     AND a.author_id=:author::nullable(uuid)
     AND (a.updated_at,a.article_id)<(:before_at::text::timestamptz,:before_id::uuid)
   ORDER BY a.updated_at DESC,a.article_id DESC LIMIT :size::integer)
  UNION ALL
  SELECT a.* FROM content.blog_article a
  WHERE a.route=:route AND a.page_id=:page_id AND a.removed=:deleted::boolean
    AND a.article_id=:target::nullable(uuid)
    AND (:author::nullable(uuid) IS NULL OR a.author_id=:author::nullable(uuid))
)
SELECT a.article_id,a.author_id,a.kind,a.language,a.slug,a.head_revision_id,a.version_id,a.updated_at,
       v.title,v.summary,v.comments_enabled,v.cover_url,v.byline,v.original_date,v.filing,
       live.revision_id AS live_id,live.published_at AS live_at,live.visibility AS live_visibility,
       pending.revision_id AS pending_id,pending.starts_at AS pending_at,pending.visibility AS pending_visibility
FROM candidates a
JOIN content.blog_revision v ON v.route=a.route AND v.page_id=a.page_id
  AND v.article_id=a.article_id AND v.revision_id=a.head_revision_id
LEFT JOIN content.blog_release live ON live.route=a.route AND live.page_id=a.page_id AND live.article_id=a.article_id
  AND live.starts_at<=:at::text::timestamptz AND (live.ends_at IS NULL OR live.ends_at>:at::text::timestamptz)
LEFT JOIN content.blog_release pending ON pending.route=a.route AND pending.page_id=a.page_id
  AND pending.article_id=a.article_id AND pending.starts_at>:at::text::timestamptz
ORDER BY a.updated_at DESC,a.article_id DESC;

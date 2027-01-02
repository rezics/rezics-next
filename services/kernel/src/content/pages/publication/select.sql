INSERT INTO content.blog_release
  (route,page_id,article_id,revision_id,starts_at,published_at,ends_at,visibility,choices)
VALUES (
  :route::integer,:page_id::uuid,:article_id::uuid,:revision_id::uuid,
  :starts_at::text::timestamptz,:published_at::text::timestamptz,:ends_at::nullable(text)::timestamptz,:visibility::text,:choices::uuid[]
);

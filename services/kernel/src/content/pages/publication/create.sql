INSERT INTO content.blog_article
  (route,page_id,article_id,author_id,kind,language,slug,head_revision_id,version_id,created_at,updated_at)
VALUES (
  :route::integer,:page_id::uuid,:article_id::uuid,:author_id::uuid,:kind::text,:language::text,:slug::text,
  :revision_id::uuid,:version_id::uuid,:at::text::timestamptz,:at::text::timestamptz
)
ON CONFLICT (route,page_id,slug) DO NOTHING;

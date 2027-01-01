INSERT INTO content.blog_revision
  (route,page_id,article_id,revision_id,editor_id,created_at,title,summary,canonical_bytes,body_sha256,search_text,
   licence,subject_ids,media_ids,comments_enabled,cover_url,byline,original_date,filing)
VALUES (
  :route::integer,:page_id::uuid,:article_id::uuid,:revision_id::uuid,:editor_id::uuid,:at::text::timestamptz,
  :title::text,:summary::text,:body::bytea,:digest::bytea,:search_text::text,
  :licence::text,:subject_ids::uuid[],:media_ids::uuid[],:comments_enabled::boolean,
  :cover_url::nullable(text),:byline::nullable(text),:original_date::nullable(text)::timestamptz,:filing::jsonb
);

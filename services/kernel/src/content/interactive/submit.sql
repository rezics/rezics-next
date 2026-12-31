WITH held AS (
  UPDATE content.interactive_package p SET expires_at=NULL
  WHERE p.route=:route::integer AND p.package_version_id=:id::uuid AND p.owner_id=:author::uuid
    AND p.state='sealed'
    AND (p.post_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM content.interactive_submission s
      WHERE s.route=p.route AND s.package_version_id=p.package_version_id OFFSET 15 LIMIT 1
    ))
  RETURNING p.route,p.package_version_id,p.owner_id,p.thread_id
)
INSERT INTO content.interactive_submission
  (route,approval_id,package_version_id,thread_id,place_id,author_id,author_principal_id,target,title,body,excerpt,
   licence,media_ids,cover_image_id,subject_id,subject_ids,draft,created_at,updated_at)
SELECT route,:approval::uuid,package_version_id,thread_id,:place::uuid,owner_id,:principal::nullable(uuid),
       :target::jsonb,:title::nullable(text),:body::bytea,:excerpt::text,:licence::text,:media::uuid[],
       :cover::nullable(uuid),:subject::nullable(uuid),:subjects::uuid[],:draft::boolean,
       :at::timestamptz,:at::timestamptz
FROM held;

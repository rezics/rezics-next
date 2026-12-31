WITH approved AS (
  UPDATE content.interactive_submission
  SET state='published', post_id=:post::uuid, revision_id=:revision::uuid,
      version=version+1, updated_at=:at::timestamptz
  WHERE route=:route::integer AND approval_id=:approval::uuid AND state='approved'
    AND package_version_id=:id::uuid AND author_id=:owner::uuid AND place_id=:place::uuid
    AND thread_id=:thread::uuid AND target=:target::jsonb AND draft=:draft::boolean
    AND title IS NOT DISTINCT FROM :title::nullable(text)
    AND body_sha256=:digest::bytea AND licence=:licence::text
    AND subject_id IS NOT DISTINCT FROM :subject::nullable(uuid)
    AND subject_ids=:subjects::uuid[] AND media_ids=:media::uuid[]
    AND cover_image_id IS NOT DISTINCT FROM :cover::nullable(uuid)
  RETURNING route,approval_id,version
)
INSERT INTO content.interactive_decision(route,approval_id,version,decision,decided_at)
SELECT route,approval_id,version,'publish',:at::timestamptz FROM approved;

UPDATE content.video_submission SET state='uploading',plan=:plan::jsonb,
  contributor_principal=CASE WHEN draft ? 'galleryStorage' THEN COALESCE(contributor_principal,:principal::nullable(uuid),owner_id)
                             ELSE contributor_principal END,
  revision=revision+1,updated_at=:at::text::timestamptz,expires_at=:expires::text::timestamptz
WHERE id=:id::uuid AND route=:route::integer;

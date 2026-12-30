WITH paused AS (
  UPDATE content.video_job SET available_at='infinity',lease_id=NULL
  WHERE route=:route::integer AND package_id=:id::uuid AND erasure_account_id IS NULL
)
UPDATE content.video_submission SET deleted_at=:at::text::timestamptz,updated_at=:at::text::timestamptz,revision=revision+1
WHERE route=:route::integer AND id=:id::uuid AND owner_id IS NOT NULL AND deleted_at IS NULL;

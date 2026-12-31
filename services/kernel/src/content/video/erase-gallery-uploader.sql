-- The digest identifies the reviewed package. Preserve the media, work and
-- clearance constraints, removing the uploader's private evidence and credit.
UPDATE content.video_submission
SET owner_id=NULL, contributor_principal=nullif(contributor_principal,:account::uuid),
    draft=jsonb_set(draft #- '{rights,credit}','{rights,evidence}','"[removed]"'::jsonb),
    revision=revision+1, updated_at=:at::text::timestamptz
WHERE route=:route::integer AND id=:id::uuid AND owner_id=:account
  AND gallery_purpose IS NOT NULL AND state='ready' AND review='approved';

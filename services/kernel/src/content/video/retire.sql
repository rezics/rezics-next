UPDATE content.video_submission
SET state=:state::text,review='pending',revision=revision+1,expires_at=NULL,
    updated_at=:at::text::timestamptz,reviewed_at=NULL,reviewed_by=NULL,
    digest=NULL,reason=NULL,appeal=NULL,appealed=false,failure=NULL,counts=NULL,plan=NULL,
    draft=CASE WHEN :state='erased' THEN '{}'::jsonb ELSE draft END,
    subject_id=CASE WHEN :state='erased' AND state NOT IN ('ready','erased') THEN NULL ELSE subject_id END,
    contributor_principal=CASE WHEN :state='erased' THEN NULL ELSE contributor_principal END,
    owner_id=CASE WHEN :anonymize::boolean THEN NULL ELSE owner_id END
WHERE route=:route::integer AND id=:id::uuid;

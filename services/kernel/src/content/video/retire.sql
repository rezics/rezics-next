UPDATE content.video_submission
SET state='erased',deleted_at=NULL,review='pending',revision=revision+1,expires_at=NULL,
    updated_at=:at::text::timestamptz,reviewed_at=NULL,reviewed_by=NULL,
    digest=NULL,reason=NULL,appeal=NULL,appealed=false,failure=NULL,counts=NULL,plan=NULL,
    draft='{}'::jsonb,
    subject_id=CASE WHEN state NOT IN ('ready','erased') THEN NULL ELSE subject_id END,
    contributor_principal=NULL,owner_id=NULL
WHERE route=:route::integer AND id=:id::uuid;

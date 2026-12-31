UPDATE content.video_submission SET state='ready',digest=:digest::text,plan=:plan::jsonb,
 expires_at=:expires::nullable(text)::timestamptz,
 revision=revision+1,updated_at=:at::text::timestamptz
WHERE route=:route::integer AND id=:id::uuid AND state='verifying' RETURNING id;

UPDATE content.music_submission SET state=:state::text,reviewed_at=:at::text::timestamptz,
  reviewed_by=:reviewer::uuid,reviewer_principal=:principal::nullable(uuid)
WHERE id=:id::uuid AND route=:route::integer;

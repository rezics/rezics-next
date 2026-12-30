-- Withdrawing releases the public catalogue slot. Restoring never bypasses a fresh independent review.
UPDATE content.music_submission SET deleted_at=NULL,
    resumed_at=CASE WHEN state='uploading' THEN :at::text::timestamptz ELSE resumed_at END,
    state=CASE WHEN state='published' THEN 'pending' ELSE state END
WHERE route=:route::integer AND owner_id=:owner::uuid AND id=:id::uuid AND deleted_at IS NOT NULL;

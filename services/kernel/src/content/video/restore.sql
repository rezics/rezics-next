WITH restored AS (
 UPDATE content.video_submission SET deleted_at=NULL,revision=revision+1,updated_at=:at::text::timestamptz,
   expires_at=CASE WHEN state='draft' THEN :at::text::timestamptz+interval '168 hours'
                   WHEN state='ready' AND draft ? 'galleryStorage' AND review<>'approved'
                     THEN :at::text::timestamptz+interval '168 hours'
                   WHEN state='uploading' THEN :at::text::timestamptz+interval '24 hours' END
 WHERE route=:route::integer AND owner_id=:owner::uuid AND id=:id::uuid AND deleted_at IS NOT NULL AND state<>'erased'
 RETURNING id,route,state,expires_at
), resumed AS (
 UPDATE content.video_job j SET available_at=CASE
   WHEN j.phase='expire' THEN COALESCE(r.expires_at,:at::text::timestamptz+interval '168 hours')
   ELSE :at::text::timestamptz END
 FROM restored r WHERE j.route=r.route AND j.package_id=r.id AND j.erasure_account_id IS NULL
   AND j.phase IN ('verify','playlists','expire')
 RETURNING j.package_id
)
SELECT r.id FROM restored r WHERE (r.state='ready' AND r.expires_at IS NULL)
 OR EXISTS (SELECT 1 FROM resumed j WHERE j.package_id=r.id);

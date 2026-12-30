SELECT placement.ready
  AND NOT EXISTS (SELECT 1 FROM content.music_submission WHERE owner_id=:account::uuid)
  AND NOT EXISTS (SELECT 1 FROM content.music_submission WHERE contributor_principal=:account)
  AND NOT EXISTS (SELECT 1 FROM content.music_submission WHERE reviewed_by=:account)
  AND NOT EXISTS (SELECT 1 FROM content.music_submission WHERE reviewer_principal=:account)
  AND NOT EXISTS (SELECT 1 FROM content.video_submission WHERE owner_id=:account::uuid)
  AND NOT EXISTS (SELECT 1 FROM content.video_submission WHERE reviewed_by=:account)
  AND NOT EXISTS (SELECT 1 FROM content.video_decision WHERE actor_id=:account)
  AND NOT EXISTS (SELECT 1 FROM content.video_decision WHERE principal_id=:account)
  AND NOT EXISTS (SELECT 1 FROM content.video_work_decision WHERE actor_id=:account)
  AND NOT EXISTS (SELECT 1 FROM content.video_work_decision WHERE principal_id=:account)
  AND NOT EXISTS (SELECT 1 FROM content.video_quota WHERE owner_id=:account)
  AND NOT EXISTS (SELECT 1 FROM content.video_job WHERE erasure_account_id=:account) AS ready
FROM core.partition_coverage placement WHERE placement.singleton;

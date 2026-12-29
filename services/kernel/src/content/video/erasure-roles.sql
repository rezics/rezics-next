-- Distinct account-leading indexes avoid scanning a large package or a full
-- audit history. A missing revision denotes the current reviewer on a submission.
(SELECT id AS package_id,NULL::integer AS revision FROM content.video_submission
 WHERE reviewed_by=:account::uuid ORDER BY id LIMIT 12)
UNION ALL
(SELECT package_id,revision FROM content.video_decision
 WHERE actor_id=:account ORDER BY package_id,revision LIMIT 12)
UNION ALL
(SELECT package_id,revision FROM content.video_decision
 WHERE principal_id=:account ORDER BY package_id,revision LIMIT 12);

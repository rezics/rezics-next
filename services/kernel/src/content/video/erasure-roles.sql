-- Drain package roles first. Only an empty package page opens the two
-- work-decision ranges, so one step never exceeds 48 raw role keys.
WITH packages AS MATERIALIZED (
  (SELECT id,NULL::integer AS revision FROM content.video_submission
   WHERE contributor_principal=:account::uuid ORDER BY id LIMIT 12)
  UNION ALL
  (SELECT id,NULL::integer AS revision FROM content.video_submission
   WHERE reviewed_by=:account::uuid ORDER BY id LIMIT 12)
  UNION ALL
  (SELECT package_id,revision FROM content.video_decision
   WHERE actor_id=:account ORDER BY package_id,revision LIMIT 12)
  UNION ALL
  (SELECT package_id,revision FROM content.video_decision
   WHERE principal_id=:account ORDER BY package_id,revision LIMIT 12)
)
SELECT id,revision,false AS work FROM packages
UNION ALL
(SELECT id,NULL::integer,true FROM content.video_work_decision
 WHERE actor_id=:account AND NOT EXISTS (SELECT 1 FROM packages) ORDER BY id LIMIT 12)
UNION ALL
(SELECT id,NULL::integer,true FROM content.video_work_decision
 WHERE principal_id=:account AND NOT EXISTS (SELECT 1 FROM packages) ORDER BY id LIMIT 12);

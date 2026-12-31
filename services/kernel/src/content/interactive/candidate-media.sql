-- The ordinary Post command exclusively owns the eventual media claim.
-- Do not let a candidate point reviewers to another uploader or Post.
SELECT m.media_id
FROM content.media m
WHERE m.route=:route::integer AND m.media_id=ANY(:ids::uuid[])
  AND m.container_id=:thread::uuid AND m.uploader_id=:author::uuid
  AND m.purpose='post-image' AND m.state='available' AND NOT m.erased
  AND NOT m.collection_pending AND NOT m.taken_down
  AND (m.claimed_item_id IS NULL OR m.claimed_item_id=:post::nullable(uuid))
  AND (m.reservation_place_id IS NULL OR m.reservation_place_id=:place::uuid)
  AND (NOT :opening::boolean OR (
       m.reservation_place_id=:place::uuid
       AND m.reservation_subject_id IS NOT DISTINCT FROM :subject::nullable(uuid)
  ))
ORDER BY m.media_id FOR SHARE OF m;

-- unbound: one Global exact build, newest curator decisions first via game_review_history.
SELECT id::text AS id, decision, subject_id::text AS subject_id, previous_subject_id::text AS previous_subject_id,
       reviewed_at::text AS reviewed_at
FROM launcher.game_review
WHERE package_id = :package_id::text AND release_id = :release_id::text
  AND (reviewed_at, id) < (:after_time::timestamptz, :after_id::uuid)
ORDER BY game_review.reviewed_at DESC, game_review.id DESC
LIMIT :limit::integer;

-- unbound: one immutable Global curator decision, retained independently of release withdrawal.
INSERT INTO launcher.game_review (id, package_id, release_id, decision, subject_id, previous_subject_id, reviewed_at)
VALUES (:id::uuid, :package_id::text, :release_id::text, :decision::text, :subject_id::nullable(uuid),
        :previous_subject_id::nullable(uuid), :at::timestamptz);

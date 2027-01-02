-- unbound: seek one Global revision per package/channel, then probe at most two exact releases.
WITH current_revision AS MATERIALIZED (
    SELECT revision, release_id, compatibility_notes, previous_release_id, previous_notes, rollout, paused
    FROM launcher.game_channel
    WHERE package_id = :package_id::text AND channel = :channel::text
    ORDER BY revision DESC LIMIT 1
)
SELECT c.revision, c.release_id, c.compatibility_notes, c.previous_release_id, c.previous_notes, c.rollout, c.paused,
       r.withdrawn_at IS NOT NULL OR r.revoked_at IS NOT NULL AS retired,
       p.id IS NOT NULL AND p.withdrawn_at IS NULL AND p.revoked_at IS NULL AS previous_live
FROM current_revision c
JOIN launcher.release r ON r.package_id = :package_id::text AND r.id = c.release_id
LEFT JOIN launcher.release p ON p.package_id = :package_id::text AND p.id = c.previous_release_id
LIMIT 1;

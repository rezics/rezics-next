-- unbound: one append per Global channel command. The revision key rejects concurrent changes.
INSERT INTO launcher.game_channel (
    package_id, channel, revision, release_id, compatibility_notes, previous_release_id, previous_notes, rollout, paused, changed_at
) VALUES (
    :package_id::text, :channel::text, :revision::integer, :release_id::text, :compatibility_notes::text,
    :previous_release_id::nullable(text), :previous_notes::nullable(text), :rollout::integer, :paused::boolean, :at::timestamptz
)
ON CONFLICT DO NOTHING
RETURNING revision;

-- migrate:up
-- The all-idle observation covers every installed leaf at one instant. Keep
-- individual samples intact for ordinary reduction and placement recovery.
ALTER TABLE library.follow_count_health
  ADD COLUMN idle_at timestamptz,
  ADD COLUMN idle_effect_at timestamptz,
  ADD COLUMN idle_placement uuid,
  ADD COLUMN idle_restore uuid,
  ADD CONSTRAINT follow_count_health_idle CHECK (
    (idle_at IS NULL AND idle_effect_at IS NULL AND idle_placement IS NULL AND idle_restore IS NULL)
    OR (node=0 AND idle_at IS NOT NULL AND idle_effect_at IS NOT NULL AND idle_effect_at<=idle_at
        AND idle_placement IS NOT NULL AND idle_restore IS NOT NULL)
  );

-- migrate:down
ALTER TABLE library.follow_count_health
  DROP CONSTRAINT follow_count_health_idle,
  DROP COLUMN idle_restore,
  DROP COLUMN idle_placement,
  DROP COLUMN idle_effect_at,
  DROP COLUMN idle_at;

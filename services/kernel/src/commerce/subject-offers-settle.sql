-- The publication wake can arrive while a worker is still reading an earlier
-- admission. Never consume a newer position or checkpoint a superseded claim.
WITH finished AS (
  DELETE FROM commerce.subject_offer_work
  WHERE partition_no = :home::integer AND source_id = :source::uuid AND identity_epoch = :identity_epoch::text::bigint
    AND lease = :lease::uuid AND :done::boolean AND wake_position = :position::text::bigint
)
UPDATE commerce.subject_offer_work
SET lease = NULL, terminal_slot = :slot::integer, after_offer = :after::uuid,
    next_run = CASE WHEN :retry::boolean AND wake_position = :position::text::bigint
                    THEN statement_timestamp() + interval '1 second' * (1 << wait_step)
                    ELSE statement_timestamp() END,
    wait_step = CASE WHEN :retry::boolean AND wake_position = :position::text::bigint
                     THEN LEAST(wait_step + 1, 9) ELSE 0 END
WHERE partition_no = :home::integer AND source_id = :source::uuid AND identity_epoch = :identity_epoch::text::bigint
  AND lease = :lease::uuid AND (NOT :done::boolean OR wake_position <> :position::text::bigint);

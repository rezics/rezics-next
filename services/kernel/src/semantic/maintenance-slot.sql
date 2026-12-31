-- The database clock arbitrates simultaneous workers. Never backfill missed ticks.
WITH claimed AS (
    INSERT INTO semantic.maintenance_slot (task, slot)
    VALUES (:task::text, floor(extract(epoch FROM statement_timestamp()) / :seconds::integer)::bigint)
    ON CONFLICT (task) DO UPDATE SET slot = EXCLUDED.slot
    WHERE semantic.maintenance_slot.slot < EXCLUDED.slot
    RETURNING 1
)
SELECT EXISTS (SELECT FROM claimed) AS claimed LIMIT 1;

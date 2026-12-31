-- The home lock was taken in a preceding statement, so a concurrent
-- admission either appears here or wakes this home after we release it.
WITH head AS MATERIALIZED (
    SELECT ready_at FROM access.effect_delivery
    WHERE consumer=:consumer::text AND partition_no=:partition_no::integer
    ORDER BY ready_at,position,event_seq
    LIMIT 1
), rescheduled AS (
    UPDATE access.effect_delivery_home h SET next_attempt=greatest(statement_timestamp(),head.ready_at),lease=NULL
    FROM head WHERE h.consumer=:consumer::text AND h.partition_no=:partition_no::integer
)
DELETE FROM access.effect_delivery_home
WHERE consumer=:consumer::text AND partition_no=:partition_no::integer AND NOT EXISTS (SELECT FROM head);

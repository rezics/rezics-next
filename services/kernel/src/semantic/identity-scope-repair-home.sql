-- Advance one home per actual page so shutdown never skips an unstarted batch.
WITH advanced AS (
    UPDATE semantic.identity_scope_repair_cursor SET next_home = (next_home + 1) % 4096
    WHERE partition_no = 0
    RETURNING (next_home + 4095) % 4096 AS home
)
SELECT home FROM advanced LIMIT 1;

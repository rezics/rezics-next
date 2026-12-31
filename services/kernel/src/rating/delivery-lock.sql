-- Acquire the lane in a separate statement so a concurrent admission that
-- committed while we waited is visible to the following READ COMMITTED page.
SELECT true AS acquired FROM rating.delivery_lane
WHERE partition_no=:partition_no::integer AND consumer=:consumer::text AND lease=:lease::uuid
LIMIT 1 FOR UPDATE;

-- Resume after the last raw key even when every obligation on the page
-- already has a wake. A blocked prefix cannot hide the next home.
WITH owner AS MATERIALIZED (
  SELECT recovery_home, recovery_after FROM community.worker_page
  WHERE task = 'dependencies' AND partition_no = 0 AND locator = '' AND lease = :lease::uuid
  FOR UPDATE
), pending AS MATERIALIZED (
  SELECT f.partition_no, f.obligation FROM owner
  CROSS JOIN LATERAL (
    SELECT partition_no, obligation FROM community.realm_discovery_frontier
    WHERE state IN ('preparing','draining')
      AND (partition_no, obligation) > (owner.recovery_home, owner.recovery_after)
    ORDER BY partition_no, obligation LIMIT 50
  ) f
), queued AS (
  INSERT INTO community.worker_page (task, partition_no, locator)
  SELECT 'frontier', partition_no, obligation FROM pending
  ON CONFLICT DO NOTHING
), boundary AS (
  SELECT partition_no, obligation FROM pending
  WHERE (SELECT count(*) FROM pending) = 50
  ORDER BY partition_no DESC, obligation DESC LIMIT 1
)
UPDATE community.worker_page
SET recovery_home = COALESCE((SELECT partition_no FROM boundary), 0),
    recovery_after = COALESCE((SELECT obligation FROM boundary), '')
WHERE task = 'dependencies' AND partition_no = 0 AND locator = '' AND lease = :lease::uuid;

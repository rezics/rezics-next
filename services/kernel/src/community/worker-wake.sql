-- A wake that races the final empty read forces one more turn. A queued
-- key keeps its place, including any wait for retry or retention.
INSERT INTO community.worker_page AS w (task, partition_no, locator)
VALUES (:task::text, :partition_no::integer, :locator::text)
ON CONFLICT (task, partition_no, locator) DO UPDATE SET again = true
WHERE w.lease IS NOT NULL;

WITH removed AS (
 DELETE FROM content.benchmark_entry WHERE version_id=:version AND id=:id AND author_id=:author RETURNING id
), cleared AS (
 DELETE FROM content.benchmark_response WHERE version_id=:version AND target_id IN (SELECT id FROM removed)
)
SELECT id FROM removed;

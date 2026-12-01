WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id, :at::timestamptz AS at
), poll AS MATERIALIZED (
  SELECT p.route, p.thread_id, p.closed_at
  FROM input i JOIN content.community_poll p ON (p.route, p.thread_id) = (i.route, i.thread_id)
  WHERE p.question IS NOT NULL
  FOR UPDATE OF p
), changed AS (
  UPDATE content.community_poll p SET closed_at = i.at
  FROM poll locked CROSS JOIN input i
  WHERE (p.route, p.thread_id) = (locked.route, locked.thread_id) AND locked.closed_at IS NULL
  RETURNING p.thread_id
)
SELECT EXISTS (SELECT 1 FROM poll) AS found, EXISTS (SELECT 1 FROM changed) AS changed
LIMIT 1;

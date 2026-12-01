WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id,
         :option_id::nullable(uuid) AS option_id, :at::timestamptz AS at
)
SELECT (p.closed_at IS NOT NULL OR (p.closes_at IS NOT NULL AND p.closes_at <= i.at)) AS closed,
       (i.option_id IS NULL OR EXISTS (
         SELECT 1 FROM content.community_poll_option o
         WHERE (o.route, o.thread_id, o.option_id) = (i.route, i.thread_id, i.option_id)
       )) AS valid_option
FROM input i JOIN content.community_poll p ON (p.route, p.thread_id) = (i.route, i.thread_id)
WHERE p.question IS NOT NULL
LIMIT 1
FOR SHARE OF p;
